const paper = {
  id: 999,
  title: "The Psychology of Waiting in Line",
  ieltsBand: 6,
  status: "published",
  submitted: false,
  started: false,
  paragraphs: Array.from({ length: 12 }, () =>
    "Waiting in queues is a universal experience. Our perception of waiting time is shaped by psychological factors. ".repeat(
      5,
    ),
  ),
  questions: Array.from({ length: 8 }, (_, i) => ({
    id: `q${i}`,
    kind: "true_false_not_given",
    stem: "The actual length of a wait is the only factor that determines how long it feels.",
    options: ["True", "False", "Not Given"],
  })),
};
function checkPanes() {
  cy.document().should((d) => {
    expect(d.documentElement.scrollWidth).to.be.at.most(
      d.documentElement.clientWidth,
    );
    expect(d.documentElement.scrollHeight).to.be.at.most(
      d.documentElement.clientHeight + 1,
    );
  });
  cy.get(".ielts-exam-questions").scrollTo("top");
  cy.get(".ielts-exam-passage").then(($a) =>
    expect($a[0].scrollHeight).to.be.greaterThan($a[0].clientHeight),
  );
  cy.get(".ielts-exam-questions").then(($q) =>
    expect($q[0].scrollHeight).to.be.greaterThan($q[0].clientHeight),
  );
  cy.get(".ielts-exam-passage").scrollTo(0, 200);
  cy.get(".ielts-exam-questions").should(($q) => expect($q[0].scrollTop).to.eq(0));
  cy.get(".ielts-exam-questions").scrollTo("bottom");
  cy.get(".ielts-exam-passage").should(($a) => expect($a[0].scrollTop).to.eq(200));
  cy.get(".ielts-exam").should(($m) =>
    expect($m[0].scrollHeight).to.be.at.most($m[0].clientHeight + 1),
  );
}
describe("Reading pane scrolling", () => {
  beforeEach(() => {
    cy.intercept("/api/**", {
      statusCode: 200,
      body: { code: 200, data: { list: [], total: 0, unreadCount: 0 } },
    });
    cy.intercept("POST", "/api/user/getCurrentUser", {
      code: 200,
      data: { id: 999, username: "layout_test", status: "active" },
    });
    cy.intercept("GET", "/api/reading-practices/999/feedback", {
      code: 200, data: { list: [] },
    });
    cy.intercept("POST", "/api/reading-practices/999/start", {
      code: 200, data: { started: true },
    }).as("start");
    cy.intercept("GET", "/api/reading-practices/999", {
      code: 200,
      data: paper,
    });
  });
  it("scrolls desktop article and questions independently with an unobstructed footer", () => {
    cy.viewport(1200, 680);
    cy.visit("/englishWorld/reading-practices/999");
    cy.contains("h1", paper.title).should("be.visible");
    cy.contains("button", "开始考试").click();
    cy.wait("@start");
    cy.contains(".ielts-exam-passage h2", paper.title).should("be.visible");
    checkPanes();
    // The exam portal must occupy the viewport, above the underlying site chrome.
    cy.get(".ielts-exam").should(($exam) => {
      const box = $exam[0].getBoundingClientRect();
      expect([box.left, box.top, box.width, box.height]).to.deep.equal([0, 0, 1200, 680]);
      const atTop = $exam[0].ownerDocument.elementFromPoint(20, 20);
      expect(atTop?.closest(".ielts-exam-header")).to.exist;
    });
    cy.get(".ielts-exam-panes").should(($c) => {
      const r = $c[0].getBoundingClientRect();
      expect(r.width).to.be.greaterThan(1150);
      // The timer and controls use their own rows. Both panes fill all remaining height.
      const doc = $c[0].ownerDocument;
      const top = doc.querySelector(".ielts-exam-status")!.getBoundingClientRect().bottom;
      const bottom = doc.querySelector(".ielts-exam-footer")!.getBoundingClientRect().top;
      expect(r.top).to.be.closeTo(top, 1);
      expect(r.height).to.be.closeTo(bottom - top, 1);
      expect(r.height).to.be.greaterThan(680 * 2 / 3);
    });
    cy.get(".ielts-exam-footer").should(($f) => {
      const r = $f[0].getBoundingClientRect();
      expect(r.bottom).to.be.at.most(680);
    });
    cy.get(".ielts-exam-questions").then(($q) =>
      cy
        .get(".ielts-exam-footer")
        .should(($f) =>
          expect($q[0].getBoundingClientRect().bottom).to.be.at.most(
            $f[0].getBoundingClientRect().top,
          ),
        ),
    );
    cy.get(".ielts-exam-questions").scrollTo("top");
    cy.get(".ielts-exam-passage").scrollTo("top");
    cy.screenshot("independent-reading-panes", { capture: "viewport" });
    cy.viewport(1024, 600);
    checkPanes();
    cy.contains("button", "交卷").click();
    cy.contains("8 道题未作答").should("be.visible");
    cy.contains("button", "继续检查").click();
    cy.get('[aria-label="第 1 题，未答"]').click().should("have.attr", "aria-current", "step");
    cy.viewport(800, 600);
    checkPanes();
    cy.get(".ielts-exam-footer").should(($f) =>
      expect($f[0].getBoundingClientRect().bottom).to.be.at.most(600),
    );
    cy.contains("button", "退出考试界面").click();
    cy.contains("button", "继续检查").click();
    cy.get(".ielts-exam").should("be.visible");
    cy.contains("button", "退出考试界面").click();
    cy.contains("button", "保存并退出").click();
    cy.location("pathname").should("eq", "/englishWorld/reading-practices");
    cy.get(".ielts-exam").should("not.exist");
    cy.get(".english-world-header").should("be.visible");
  });
  it("scrolls result explanations independently of the original passage", () => {
    cy.intercept("GET", "/api/reading-practices/999/result", {
      code: 200,
      data: {
        practiceId: 999,
        score: 100,
        correctCount: 8,
        total: 8,
        submittedAt: "2026-10-12T10:00:00Z",
        results: paper.questions.map((q) => ({
          ...q,
          correct: true,
          correctIndex: 0,
          selectedIndex: 0,
          explanation: "根据原文可判断这个陈述与文章一致。",
          evidence: {
            paragraph: 1,
            quote: "Waiting in queues is a universal experience.",
          },
        })),
      },
    });
    cy.viewport(1200, 680);
    cy.visit("/englishWorld/reading-practices/999/result");
    cy.contains("考试已完成").should("be.visible");
    cy.get(".ielts-exam-feedback").should("have.length", 8)
      .first().should("contain", "根据原文可判断这个陈述与文章一致。");
    checkPanes();
  });
  it("keeps mobile article and question tabs", () => {
    cy.viewport(390, 844);
    cy.visit("/mobile/reading-practices/999");
    cy.contains("h1", paper.title).should("be.visible");
    cy.contains("button", "开始考试").click();
    cy.wait("@start");
    cy.contains(".ielts-exam-passage h2", paper.title).should("be.visible");
    cy.get(".ielts-exam-passage").should("be.visible");
    cy.get(".ielts-exam-questions").should("not.be.visible");
    cy.contains("button", "作答题目").click();
    cy.get(".ielts-exam-questions").should("be.visible");
  });
});
