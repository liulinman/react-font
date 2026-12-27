import { loginTestAccount } from "./login-test-account";

// Real NestJS/MySQL with a fresh, isolated account. No AI calls or stubbed writes.
const words = [
  { englishWord: "hillslope", englishChinese: "山坡", englishNote: "原笔记", englishPartSpeech: [2], englishLevel: 2 },
  { englishWord: "upslope", englishChinese: "上坡" },
  { englishWord: "downslope", englishChinese: "下坡" },
];
function checkSavedWord(meaning: string) {
  cy.request("POST", "/api/english/filterWordList", {
    englishWord: "hillslope", page: 1, pageSize: 10,
  }).then(({ body }) => {
    expect(body.data.list).to.have.length(1);
    const [word] = body.data.list;
    expect(word).to.include({ englishWord: "hillslope", englishChinese: meaning, englishLevel: 2, englishNote: "原笔记" });
    expect(word.englishPartSpeech).to.deep.equal([2]);
  });
}
describe("Personal Web word library", () => {
  beforeEach(() => {
    cy.task<{ account: { username: string; password: string } }>("resetDatabase", null, { timeout: 60000 })
      .then(({ account }) => loginTestAccount(account));
    cy.request("POST", "/api/english/importMissingWords", { words, overwriteExisting: false })
      .its("body.data.inserted").should("eq", 3);
  });

  it("retains three named words from separate searches until cleared", () => {
    cy.viewport(1440, 900);
    cy.visit("/englishWorld/words");
    for (const { englishWord } of words) {
      cy.get('input[placeholder="搜索单词或短语"]').clear().type(englishWord);
      cy.get(".word-dictionary-row").should("have.length", 1).and("contain", englishWord);
      cy.get('input[aria-label="选择 ' + englishWord + '"]').check();
    }
    cy.viewport(820, 1180);
    cy.contains(".word-selection-summary", "已选 3 个词").should("be.visible");
    cy.get('button[aria-label="查看已选词"]').click();
    for (const { englishWord } of words) cy.contains(".ant-modal", englishWord).should("be.visible");
    cy.screenshot("personal-words-ipad", { capture: "viewport" });
    cy.get(".ant-modal-close").click();
    cy.get('button[aria-label="听写与练习"]').should("be.enabled");
    cy.get('.word-selection-summary button[aria-label="清空选择"]').click();
    cy.get('button[aria-label="听写与练习"]').should("be.disabled");
  });

  it("cancels without changes then updates only the selected meaning", () => {
    cy.viewport(1024, 768);
    cy.visit("/englishWorld/bulk-import");
    cy.get('.bulk-import-switch [role="switch"]').should("have.attr", "aria-checked", "true").click();
    cy.get(".bulk-import-textarea").type("hillslope");
    cy.contains("button", "解析预览").click();
    cy.contains(".bulk-import-preview-field", "中文释义").find("input").clear().type("山的斜坡");
    cy.get('[aria-label="更新已有词条"]').should("have.attr", "aria-checked", "false").click();
    cy.contains("button", "核对变更").click();
    cy.get(".bulk-review-change input:checked").should("have.length", 0);
    cy.contains(".bulk-review-change", "中文释义").should("contain", "山坡").and("contain", "山的斜坡").click();
    cy.contains("button", "返回检查").click();
    checkSavedWord("山坡");
    cy.contains("button", "核对变更").click();
    cy.contains(".bulk-review-change", "掌握程度").should("be.visible");
    cy.get(".bulk-review-change input:checked").should("have.length", 0);
    cy.contains(".bulk-review-change", "中文释义").click();
    cy.contains("更新 1 个词的 1 项").should("be.visible");
    cy.screenshot("personal-words-review", { capture: "viewport" });
    cy.contains("button", "确认导入").click();
    cy.contains("tr", "hillslope").should("contain", "已更新").and("contain", "原笔记");
    checkSavedWord("山的斜坡");
  });
});
