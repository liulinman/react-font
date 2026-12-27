describe("bulk import conflict confirmation", () => {
  beforeEach(() => {
    cy.intercept("GET", "/api/notifications?*", { code: 200, data: { list: [], total: 0 } });
    cy.intercept("GET", "/api/notifications/unread-count", { code: 200, data: { count: 0 } });
    cy.intercept("GET", "/api/notifications/events", { statusCode: 204 });
    cy.intercept("POST", "/api/user/getCurrentUser", {
      code: 200,
      message: "ok",
      data: {
        id: 1,
        username: "tester",
        avatar: "",
        createTime: "2026-01-01 00:00:00",
        updateTime: "2026-01-01 00:00:00",
      },
    }).as("currentUser");
  });

  it("does not import skipped words until the learner confirms", () => {
    let importRequests = 0;

    cy.intercept("POST", "**/bulkImportWords/preview", {
      code: 200,
      message: "ok",
      data: {
        receivedTextLength: 27,
        extracted: 3,
        aiEnhanced: false,
        items: [
          { englishWord: "mitigate" },
          { englishWord: "resilient" },
          { englishWord: "Mitigate" },
        ],
      },
    }).as("bulkPreview");

    cy.intercept("POST", "**/importMissingWords/preview", {
      code: 200,
      message: "ok",
      data: {
        received: 3,
        normalized: 2,
        importable: 1,
        skippedExisting: 1,
        skippedDuplicate: 1,
        existingWords: ["resilient"],
        duplicateWords: ["mitigate"],
      },
    }).as("conflictPreview");

    cy.intercept("POST", "**/importMissingWords", (request) => {
      importRequests += 1;
      expect(request.body.words.map((word: { englishWord: string }) => word.englishWord))
        .to.deep.equal(["mitigate"]);
      request.reply({
        code: 200,
        message: "ok",
        data: {
          received: 1,
          normalized: 1,
          inserted: 1,
          skippedExisting: 0,
          skippedDuplicate: 0,
          insertedWords: ["mitigate"],
          skippedWords: [],
          updated: 0,
          updatedWords: [],
        },
      });
    }).as("importWords");

    cy.visit("/englishWorld/bulk-import");
    cy.wait("@currentUser");
    cy.get(
      'textarea[placeholder="支持换行、逗号、序号、英文 + 中文释义混合粘贴"]',
    ).type("mitigate\nresilient\nMitigate", {
      parseSpecialCharSequences: false,
    });
    cy.contains("button", "解析预览").click();
    cy.wait("@bulkPreview");
    cy.contains("button", "确认导入").click();
    cy.wait("@conflictPreview");

    cy.contains("发现已有或重复词条，是否继续？").should("be.visible");
    cy.contains("继续后将新增 1 个词条").should("be.visible");
    cy.then(() => expect(importRequests).to.equal(0));

    cy.contains("button", "继续导入").click();
    cy.wait("@importWords");
    cy.then(() => expect(importRequests).to.equal(1));
    cy.contains("已导入 1 个词条").should("be.visible");
    cy.contains("跳过 2 个已有/重复词").should("be.visible");
    cy.contains("tr", "resilient")
      .should("contain", "已跳过，保留原值")
      .and("not.contain", "不会")
      .and("not.contain", "未分类");
  });

  it("reviews existing values before selectively updating a word on iPad", () => {
    let writes = 0;
    cy.viewport(1024, 768);
    cy.intercept("POST", "**/bulkImportWords/preview", {
      code: 200, data: {
        receivedTextLength: 13, extracted: 2, aiEnhanced: true,
        items: [
          { englishWord: "probe", englishChinese: "探测器", englishNote: "新笔记" },
          { englishWord: "stratum", englishChinese: "地层" },
        ],
      },
    });
    cy.intercept("POST", "**/importMissingWords/preview", req => {
      expect(req.body.overwriteExisting).to.equal(true);
      req.reply({
        code: 200, data: {
          received: 2, normalized: 2, importable: 1,
          skippedExisting: 1, skippedDuplicate: 0,
          existingWords: ["probe"], duplicateWords: [],
          existingEntries: [{
            id: 3, englishWord: "probe", englishChinese: "探测",
            englishType: 0, englishLevel: 2, englishPartSpeech: [1],
            englishNote: "原笔记",
          }],
        },
      });
    }).as("review");
    cy.intercept("POST", "**/importMissingWords", req => {
      writes += 1;
      expect(req.body.overwriteExisting).to.equal(false);
      expect(req.body.selectedUpdates).to.deep.equal([
        { id: 3, englishWord: "probe", fields: ["englishChinese"], englishChinese: "探测" },
      ]);
      req.reply({
        code: 200, data: {
          received: 2, normalized: 2, inserted: 1, updated: 1,
          insertedWords: ["stratum"], updatedWords: ["probe"],
          skippedWords: [], skippedExisting: 0, skippedDuplicate: 0,
        },
      });
    }).as("save");
    cy.visit("/englishWorld/bulk-import");
    cy.wait("@currentUser");
    cy.get(".bulk-import-textarea").type("probe\nstratum");
    cy.contains("button", "解析预览").click();
    cy.get('[aria-label="更新已有词条"]').should("have.attr", "aria-checked", "false").click();
    cy.contains("button", "核对变更").click();
    cy.wait("@review");
    cy.contains("核对已有词条的变更").should("be.visible");
    cy.contains(".bulk-review-change", "掌握程度").should("be.visible").and("contain", "熟练").and("contain", "不会");
    cy.get(".bulk-review-change input:checked").should("have.length", 0);
    cy.contains(".bulk-review-change", "中文释义").click();
    cy.contains("button", "返回检查").click();
    cy.then(() => expect(writes).to.equal(0));
    cy.contains("button", "核对变更").click();
    cy.wait("@review");
    cy.viewport(820, 1180);
    cy.get(".bulk-review-change input:checked").should("have.length", 0);
    cy.contains(".bulk-review-change", "中文释义").click();
    cy.contains("更新 1 个词的 1 项").should("be.visible");
    cy.contains("button", "确认导入").click();
    cy.wait("@save");
    cy.then(() => expect(writes).to.equal(1));
    cy.contains("tr", "probe")
      .should("contain", "探测器")
      .and("contain", "熟练")
      .and("contain", "原笔记")
      .and("contain", "已更新");
  });

  it("never writes during review even when every word is new", () => {
    let writes = 0;
    cy.intercept("POST", "**/bulkImportWords/preview", {
      code: 200, data: {
        receivedTextLength: 7, extracted: 1, aiEnhanced: false,
        items: [{ englishWord: "stratum" }],
      },
    });
    cy.intercept("POST", "**/importMissingWords/preview", {
      code: 200, data: {
        received: 1, normalized: 1, importable: 1, skippedExisting: 0,
        skippedDuplicate: 0, existingWords: [], duplicateWords: [], existingEntries: [],
      },
    });
    cy.intercept("POST", "**/importMissingWords", req => {
      writes += 1;
      req.reply({
        code: 200, data: {
          received: 1, normalized: 1, inserted: 1, updated: 0,
          insertedWords: ["stratum"], updatedWords: [],
          skippedWords: [], skippedExisting: 0, skippedDuplicate: 0,
        },
      });
    }).as("saveNew");
    cy.visit("/englishWorld/bulk-import");
    cy.wait("@currentUser");
    cy.get(".bulk-import-textarea").type("stratum");
    cy.contains("button", "解析预览").click();
    cy.get('[aria-label="更新已有词条"]').click();
    cy.contains("button", "核对变更").click();
    cy.contains("确认新增词条").should("be.visible");
    cy.then(() => expect(writes).to.equal(0));
    cy.contains("button", "确认导入").click();
    cy.wait("@saveNew");
    cy.then(() => expect(writes).to.equal(1));
  });
});
