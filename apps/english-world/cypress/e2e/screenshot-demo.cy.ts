describe("Daily learning dashboard", () => {
  const user = {
    id: 1,
    username: "tester",
    createTime: "2026-01-01 00:00:00",
    updateTime: "2026-01-01 00:00:00",
  };

  beforeEach(() => {
    cy.intercept("GET", "/api/notifications/unread-count", {code:200,data:{count:0}});
    cy.intercept("GET", "/api/mcp-access/tokens", {code:200,data:{items:[]}});
    cy.intercept("GET", "/api/mcp-access/audit", {code:200,data:{items:[]}});
    cy.intercept("GET", "/api/mcp-access/info", {code:200,data:{endpoint:"/mcp",transport:"http",auth:"bearer"}});

    cy.intercept("GET", "/api/notifications*", {code:200,data:{list:[],total:0,count:0,nextCursor:null}});
    cy.intercept("GET", "/api/notifications/events", {headers:{"content-type":"text/event-stream"},body:": mock notification stream\n\n"});

    cy.intercept("POST", "/api/user/captcha", {code:200,data:{captchaId:"mock-captcha",imageDataUrl:"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP/QAAAAASUVORK5CYII=",expiresIn:120}});
    cy.intercept("GET", "/api/ai-learning/history", {code:200,data:{sessions:[],reviewWordIds:[]}});
    cy.intercept("POST", "/api/english/filterWordList", {code:200,data:{list:[{id:1,englishWord:"resilient",englishChinese:"有韧性的"}],total:1}}).as("words");
    cy.intercept("POST", "/api/user/getCurrentUser", {
      code: 200,
      message: "ok",
      data: user,
    });

    cy.intercept("POST", "/api/user/login", {
      code: 200,
      message: "ok",
      data: { user },
    }).as("login");

    cy.intercept("POST", "/api/config/getAll", {
      code: 200,
      message: "ok",
      data: {},
    }).as("settings");

    cy.intercept("POST", "/api/learning-session/capabilities", {
      code: 200, data: { modes: [{ mode: "listening", status: "enabled" }] },
    });
    cy.intercept("POST", "/api/learning-session/preview", {
      code: 200,
      data: {
        wordCount: 3, estimatedSeconds: 105,
        words: [1, 2, 3].map((wordId) => ({ wordId, adaptationStatus: "adapted" })),
      },
    }).as("preview");
    cy.intercept("POST", "/api/learning-session/create", { statusCode: 409 }).as("create");

    cy.intercept("POST", "/api/daily-coach/summary", {
      code: 200,
      message: "ok",
      data: {
        totalWords: 513,
        todayNewWords: 4,
        reciteAccuracy: 72,
        levelDistribution: [
          { level: 0, count: 18 },
          { level: 1, count: 37 },
          { level: 2, count: 328 },
          { level: 3, count: 130 },
        ],
        weakWords: [
          { id: 1, word: "memorable", meaning: "难忘的", level: 0 },
          { id: 2, word: "gradient", meaning: "坡度，斜率", level: 1 },
          { id: 3, word: "resilient", meaning: "有韧性的，能迅速恢复的", level: 0 },
        ],
        suggestedActions: [
          {
            type: "review",
            title: "开始今日复习",
            description: "优先处理低掌握度单词，完成一轮短复习。",
            wordIds: [1, 2, 3],
            estimatedMinutes: 4,
          },
          {
            type: "context",
            title: "进入语境练习",
            description: "把薄弱词放进短阅读和选择题里巩固。",
            wordIds: [1, 2, 3],
            estimatedMinutes: 8,
          },
        ],
      },
    }).as("dailyCoach");

    cy.intercept("POST", "/api/memory-map/overview", {
      code: 200,
      message: "ok",
      data: {
        levels: [
          { level: 0, count: 18 },
          { level: 1, count: 37 },
          { level: 2, count: 328 },
          { level: 3, count: 130 },
        ],
        dueWords: [{ id: 1, word: "memorable", meaning: "难忘的", level: 0 }],
        weakWords: [{ id: 3, word: "resilient", meaning: "有韧性的，能迅速恢复的", level: 0 }],
        recentMistakes: [{ id: 2, word: "gradient", meaning: "坡度，斜率", level: 1 }],
        streakLikeStats: { recentSessions: 6, recentAccuracy: 72 },
      },
    }).as("memoryMap");
  });

  for (const [width, height] of [[768, 1024], [820, 1180], [1024, 768]]) {
    it(`opens a listening preview from the dashboard at ${width} × ${height}`, () => {
      cy.viewport(width, height);
      cy.visit("/englishWorld");
      cy.wait(["@dailyCoach", "@memoryMap"]);
      cy.get(".ew-today-words li").should("have.length", 3);
      cy.get(".ew-today a, .ew-today button").each(($control) => {
        expect($control[0].getBoundingClientRect().height).to.be.at.least(44);
      });
      cy.document().then((doc) => expect(doc.documentElement.scrollWidth).to.be.at.most(width));
      cy.get("@words.all").should("have.length", 0);
      cy.screenshot(`today-${width}`, { capture: "viewport" });
      cy.contains("button", "听写与练习").click();
      cy.wait("@preview").its("request.body").should("deep.equal", {
        selectedModes: ["listening"], wordIds: [1, 2, 3],
      });
      cy.contains('[role="dialog"]', "范围：今日推荐").should("be.visible");
      cy.contains("button", "开始听写").should("be.enabled");
      cy.get("@create.all").should("have.length", 0);
      cy.location("pathname").should("eq", "/englishWorld");
    });
  }

  it("captures the desktop focus studio", () => {
    cy.viewport(1440, 960);
    cy.visit("/englishWorld");

    cy.location("pathname").should("eq", "/englishWorld");
    cy.wait("@dailyCoach");
    cy.wait("@memoryMap");
    cy.contains("h1", "今日复习").should("be.visible");
    cy.contains("button", "听写与练习").should("be.enabled");
    cy.screenshot("focus-studio-today", { capture: "viewport" });
    cy.contains(".english-world-nav a", "选词听力填空").click();
    cy.location("pathname").should("eq", "/englishWorld/ai-listening");
    cy.contains("h1", "选词听力填空").should("be.visible");
    cy.wait("@words");
    cy.contains("label", "resilient").find('input[type="checkbox"]').check();
    cy.get('[aria-label="本轮已选单词"]').should("contain.text", "resilient");
    cy.contains("button", "先复习单词").should("be.enabled");
    cy.screenshot("focus-studio-listening-selection", { capture: "viewport" });
  });
});
