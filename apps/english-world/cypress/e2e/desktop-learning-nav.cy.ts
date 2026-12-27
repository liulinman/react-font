describe("Web learning navigation", () => {
  const path = "/englishWorld/reading-practices";
  const saved = "?mode=practice&source=personal&view=favorites";
  beforeEach(() => {
    cy.intercept("POST", "**/user/getCurrentUser", { code: 200, data: { id: 1, username: "navigation-test" } });
    cy.intercept("GET", "**/notifications?*", { code: 200, data: { list: [], total: 0 } });
    cy.intercept("GET", "**/notifications/unread-count", { code: 200, data: { count: 0 } });
    for (const stream of ["notifications/events", "context-lab/task-events"]) {
      cy.intercept("GET", "**/" + stream, { statusCode: 200, headers: { "content-type": "text/event-stream" }, body: "" });
    }
    cy.intercept("POST", "**/context-lab/history", { code: 200, data: { list: [], total: 0 } });
    cy.intercept("GET", "**/browser-reading/favorites", { code: 200, data: { items: [] } });
    cy.intercept("POST", "**/english/filterWordList", { code: 200, data: { list: [], total: 0, totalPages: 0 } });
    cy.intercept("GET", "**/ai-learning/history", { code: 200, data: { sessions: [], reviewWordIds: [] } });
    cy.intercept("**/api/word-books*").as("books");
    cy.intercept("**/api/intensive-reading*").as("intensive");
  });

  it("redirects retired bookmarks without loading their data and separates the three reading destinations", () => {
    cy.viewport(1440, 900);
    cy.visit("/englishWorld/intensive-reading/5/review");
    cy.location("pathname").should("eq", path);
    cy.contains("h1", "阅读出题与练习").should("be.visible");
    for (const name of ["文章精读", "复习手册", "老师发的题", "单词复习"]) {
      cy.contains(".english-world-nav a", new RegExp("^" + name + "$")).should("not.exist");
    }
    cy.get('.english-world-nav [aria-label="阅读"] a').should("have.length", 3);
    cy.get("main").find('a[href*="view=favorites"]').should("not.exist");
    cy.contains(".english-world-nav a", "雅思单篇计时").click();
    cy.contains("h1", "雅思单篇计时").should("be.visible");
    cy.contains("选择考试文章").should("be.visible");
    cy.contains("生成练习包").should("not.exist");
    cy.contains(".english-world-nav a", "好题收藏").click();
    cy.location("search").should("eq", saved);
    cy.reload();
    cy.get('.english-world-nav [aria-current="page"]').should("have.text", "好题收藏");
    cy.get(".english-world-context-bar").should("contain", "好题收藏");
    cy.visit("/englishWorld/word-books/35");
    cy.location("pathname").should("eq", "/englishWorld/words");
    cy.contains("添加单词").should("be.visible");
    cy.contains("制作复习手册").should("not.exist");
    cy.get("@books.all").should("have.length", 0);
    cy.get("@intensive.all").should("have.length", 0);
  });

  it("preserves the current page and explicit sidebar preference through tablet rotation", () => {
    cy.viewport(768, 1024);
    cy.visit(path + saved);
    cy.get('[aria-label="打开导航"]').should("be.visible").click();
    cy.get('.ant-drawer-content .ew-nav-link[aria-current="page"]').should("have.text", "好题收藏");
    cy.contains(".ant-drawer-content a", "阅读出题与练习").click();
    cy.contains("h1", "阅读出题与练习").should("be.visible");
    cy.get('[aria-label="打开导航"]').should("have.attr", "aria-expanded", "false");
    cy.viewport(1024, 768);
    cy.get('[aria-label="展开侧栏"]').should("be.visible").click();
    cy.contains(".english-world-nav a", "好题收藏").click();
    cy.viewport(820, 1180);
    cy.contains("h1", "好题收藏").should("be.visible");
    cy.viewport(1024, 768);
    cy.get('[aria-label="收起侧栏"]').should("be.visible");
    cy.get(".english-world-main").should(el => expect(el[0].scrollWidth).to.be.at.most(el[0].clientWidth));
    cy.location("search").should("eq", saved);
  });

  it("keeps separate search selections and clears them only on demand", () => {
    cy.viewport(1024, 768);
    const entries = ["probe", "detect", "magnetic"].map((englishWord, index) => ({
      id: index + 1, englishWord, englishChinese: "示例", englishLevel: 1, englishPartSpeech: [0],
      englishType: 0, englishNote: "", englishPhonetic: "",
    }));
    cy.intercept("GET", "**/browser-reading/words/*/sources", { code: 200, data: [] });
    cy.intercept("POST", "**/english/filterWordList", req => {
      const list = entries.filter(w => !req.body.englishWord || w.englishWord === req.body.englishWord);
      req.reply({ code: 200, data: { list, total: list.length, totalPages: 1, page: 1, pageSize: 10 } });
    }).as("searchWords");
    cy.visit("/englishWorld/words");
    cy.wait("@searchWords");
    cy.contains("勾选 1–20 个词").should("be.visible");
    for (const { englishWord } of entries) {
      cy.get('input[placeholder="搜索单词或短语"]').clear().type(englishWord);
      cy.get(".word-dictionary-row").should("have.length", 1);
      cy.get('input[aria-label="选择 ' + englishWord + '"]').check();
    }
    cy.contains(".word-selection-summary", "已选 3 个词").should("be.visible");
    cy.viewport(820, 1180);
    cy.get('button[aria-label="听写与练习"]').should("be.enabled");
    cy.get('button[aria-label="查看已选词"]').click();
    for (const { englishWord } of entries) cy.contains(".ant-modal", englishWord).should("be.visible");
    cy.get(".ant-modal-close").click();
    cy.get('.word-selection-summary button[aria-label="清空选择"]').click();
    cy.get('button[aria-label="听写与练习"]').should("be.disabled");
  });

  it("distinguishes personal random words from core words and pasted articles", () => {
    cy.viewport(1440, 900);
    cy.visit(path + "?mode=practice&source=personal");
    cy.get(".ew-reading-source select").should("have.value", "proficiency");
    cy.get(".context-lab-level-picker input:checked").should("have.length", 2);
    cy.get(".ew-reading-source select").select("雅思核心词");
    cy.get(".ew-reading-source select").should("have.value", "ielts-core");
    cy.get(".ew-reading-source select").select("从我的词库随机抽取");
    cy.get(".context-lab-level-picker").should("not.exist");
    cy.intercept("POST", "**/context-lab/generate-task", { statusCode: 503, body: { code: 503, message: "请重试" } }).as("random");
    cy.contains("button", "生成练习包").click();
    cy.wait("@random").its("request.body").should("include", { sourceType: "random", count: 20, ieltsBand: 7 });
    cy.contains(".ew-reading-source label", "粘贴文章").click();
    cy.get('[aria-label="抽取词数"]').should("not.exist");
    cy.contains(".ew-reading-source label", "从词库选词").click();
    cy.get(".ew-reading-source select").should("have.value", "ielts-random");
  });

  it("shows how to collect a question and counts only the pending round", () => {
    cy.viewport(820, 1180);
    cy.visit(path + saved);
    cy.contains("summary", "查看电脑 Chrome 插件用法").click();
    cy.contains("点题目旁的星标").should("be.visible");
    const items = [1,2,3].map(i => ({
      id: "7d9faa58-c486-4cc1-9b12-2122ef31579" + i, stem: "Which idea is supported " + i + "?",
      attemptCount: 1, savedAt: "2026-12-25T10:00:00Z", mastered: i === 3, sentences: ["An example."],
    }));
    cy.intercept("GET", "**/browser-reading/favorites", { code: 200, data: { items } });
    cy.reload();
    cy.contains("button", "复习待练 2 题").should("be.visible");
    cy.contains(".rf-filters button", "已掌握").click();
    cy.contains("button", "重做当前 1 题").should("be.visible");
  });

  it("resumes the same listening attempt from the row and confirms a restart", () => {
    const material = { id: "material-1", title: "Booking a campus tour", status: "ready",
      source: "AI原创模拟", requestedParts: [1], completedParts: 1, createdAt: Date.now(),
      sections: [{ part: 1, title: "Booking", audioCount: 1, groups: [] }] };
    const attempt = { id: "attempt-1", materialId: material.id, title: material.title,
      mode: "training", status: "ready", createdAt: Date.now(), interrupted: false };
    cy.intercept("GET", "**/ielts-listening/materials", { code: 200, data: [material] });
    cy.intercept("GET", "**/ielts-listening/attempts", { code: 200, data: [attempt] });
    cy.intercept("POST", "**/ielts-listening/attempts", { statusCode: 409 }).as("newAttempt");
    cy.intercept("GET", "**/ielts-listening/attempts/attempt-1", { statusCode: 503 }).as("resume");
    cy.visit("/englishWorld/ielts-listening");
    cy.on("window:confirm", message => {
      expect(message).to.include("上次的作答会保留");
      return false;
    });
    cy.contains(".ielts-record-actions button", "重新练习").click();
    cy.contains(".ielts-record-actions button", "继续作答").click();
    cy.wait("@resume");
    cy.location("search").should("eq", "?attempt=attempt-1");
    cy.get("@newAttempt.all").should("have.length", 0);
  });

  for (const old of ["ielts-core", "recite"]) {
    it("preserves the scene listening redirect for " + old, () => {
      cy.visit("/englishWorld/" + old);
      cy.location("pathname").should("eq", "/englishWorld/ai-listening");
      cy.contains("h1", "选词听力填空").should("be.visible");
    });
  }
});
