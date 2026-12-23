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
    cy.contains("h1", "自主练习").should("be.visible");
    for (const name of ["文章精读", "复习手册", "老师发的题", "单词复习"]) {
      cy.get(".english-world-nav").should("not.contain", name);
    }
    cy.get('.english-world-nav [aria-label="阅读练习"] a').should("have.length", 3);
    cy.get("main").find('a[href*="view=favorites"]').should("not.exist");
    cy.contains(".english-world-nav a", "雅思考试").click();
    cy.contains("h1", "雅思考试").should("be.visible");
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
    cy.contains(".ant-drawer-content a", "自主练习").click();
    cy.contains("h1", "自主练习").should("be.visible");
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

  for (const old of ["ielts-core", "recite"]) {
    it("preserves the scene listening redirect for " + old, () => {
      cy.visit("/englishWorld/" + old);
      cy.location("pathname").should("eq", "/englishWorld/ai-listening");
      cy.contains("h1", "场景听力").should("be.visible");
    });
  }
});
