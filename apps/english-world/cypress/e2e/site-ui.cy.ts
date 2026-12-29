import { loginTestAccount } from "../integration/login-test-account";

// The assigned reading list and its admin menu require the isolated classroom build.
const learner = { username: "automation_learner", password: "Automation123!" };
function useLearner() {
  // A failed login should fail this case only. Reuse a verified session so the
  // suite never has to raise the real login rate limit for its 22 page checks.
  cy.session(
    learner.username,
    () => {
      loginTestAccount(learner);
    },
    {
      validate() {
        cy.request("POST", "/api/user/getCurrentUser", {})
          .its("body.data.username")
          .should("equal", learner.username);
      },
    },
  );
}

function checkPageWidth() {
  cy.document().should(({ documentElement }) => {
    expect(documentElement.scrollWidth).to.be.at.most(
      documentElement.clientWidth,
    );
  });
}

describe(
  "Site presentation and navigation",
  { viewportWidth: 1200, viewportHeight: 800 },
  () => {
    const pages = [
      ["", "今日复习"],
      ["/words", "我的单词"],
      ["/ai-word", "AI 查词"],
      ["/bulk-import", "批量导入"],
      ["/overwrite-stats", "重复更新次数"],
      ["/recite", "选词听力填空", "/ai-listening"],
      ["/context-lab", "自己出的题", "/reading-practices"],
      ["/ielts-core", "选词听力填空", "/ai-listening"],
      ["/memory-map", "单词复习进度"],
      ["/knowledge-notes", "知识笔记"],
      ["/reading-practices", "老师发的题"],
      ["/stats", "词库统计"],
      ["/settings", "设置"],
    ] as const;
    for (const [path, label, destination = path] of pages) {
      it(`desktop ${path || "home"}`, () => {
        useLearner();
        cy.visit("/englishWorld" + path);
        cy.location("pathname", { timeout: 15000 }).should(
          "eq",
          "/englishWorld" + destination,
        );
        cy.get(".english-world-main", { timeout: 15000 }).should("be.visible");
        cy.get(".english-world-context-path strong").should("have.text", label);
        checkPageWidth();
        cy.get(".english-world-nav").should(($nav) => {
          expect($nav[0].scrollWidth).to.be.at.most($nav[0].clientWidth + 1);
        });
        cy.screenshot(`desktop-${path.replace("/", "") || "home"}`, {
          capture: "viewport",
        });
      });
    }

    it("populated reading list and dark theme", () => {
      useLearner();
      cy.intercept(
        { method: "GET", pathname: "/api/reading-practices" },
        {
          code: 200,
          data: {
            total: 2,
            list: [
              {
                id: 701,
                title: "How Urban Trees Cool Their Neighbourhoods",
                ieltsBand: 6,
                questionCount: 5,
                submitted: true,
                score: 80,
                status: "published",
              },
              {
                id: 702,
                title: "The Psychology of Waiting in Line",
                ieltsBand: 6,
                questionCount: 5,
                submitted: false,
                status: "published",
              },
            ],
          },
        },
      ).as("assignedReading");
      cy.visit("/englishWorld/reading-practices");
      cy.wait("@assignedReading");
      cy.contains("h2", "How Urban Trees").should("be.visible");
      cy.contains("a", "查看解析")
        .should("be.visible")
        .and("have.attr", "href", "/englishWorld/reading-practices/701/result");
      cy.contains("h2", "The Psychology of Waiting").should("be.visible");
      cy.screenshot("reading-list-populated", { capture: "viewport" });
      cy.window().then((win) =>
        win.localStorage.setItem(
          "english-world-theme",
          JSON.stringify({ appearance: "dark", accent: "blue" }),
        ),
      );
      cy.reload();
      cy.wait("@assignedReading");
      cy.get("html").should("have.attr", "data-theme", "dark");
      cy.contains("h2", "How Urban Trees").should("be.visible");
      cy.screenshot("reading-list-dark", { capture: "viewport" });
    });

    it("login has a usable form", () => {
      useLearner();
      cy.request("POST", "/api/user/logout", {});
      cy.visit("/login");
      for (const field of ["username", "password", "captcha", "submit"]) {
        cy.get(`[data-cy="login-${field}"]`)
          .should("be.visible")
          .and("be.enabled");
      }
      cy.screenshot("login", { capture: "viewport" });
    });

    it("collapsed sidebar remains navigable", () => {
      useLearner();
      cy.visit("/englishWorld/reading-practices");
      cy.get('button[aria-label="收起侧栏"]').click();
      cy.get('button[aria-label="展开侧栏"]').should("be.visible");
      cy.reload();
      cy.get('button[aria-label="展开侧栏"]').should("be.visible").click();
      cy.get('button[aria-label="收起侧栏"]').should("be.visible");
    });

    for (const path of [
      "/mobile",
      "/mobile/words",
      "/mobile/me",
      "/mobile/reading-practices",
      "/mobile/me/notifications",
    ]) {
      it(`mobile ${path}`, () => {
        useLearner();
        cy.viewport(390, 844);
        cy.visit(path);
        cy.location("pathname").should("eq", path);
        cy.get("h1", { timeout: 15000 }).should("be.visible");
        checkPageWidth();
        cy.screenshot(path.replaceAll("/", "-"), { capture: "viewport" });
      });
    }

    it("admin pages and narrow navigation", () => {
      cy.request({
        method: "POST",
        url: "/api/admin/login",
        body: { username: "automation_admin", password: "AutomationAdmin123!" },
        log: false,
      });
      cy.visit("/admin/");
      for (const name of [
        "阅读练习",
        "用户管理",
        "公告发布",
        "定时任务",
        "历史记录",
      ]) {
        cy.contains("nav button", name, { timeout: 15000 }).click();
        cy.get(".admin-toolbar h1").should("contain", name);
        cy.screenshot(`admin-${name}`, { capture: "viewport" });
      }
      cy.viewport(390, 844);
      cy.get(".admin-nav").should("be.visible");
      cy.contains("nav button", "历史记录").scrollIntoView().click();
      checkPageWidth();
    });
  },
);
