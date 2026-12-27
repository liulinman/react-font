import { loginTestAccount } from "./login-test-account";

const start = "/englishWorld/ielts-writing";
const journal = "/englishWorld/journal";
const entry = 'textarea[aria-label="日记正文"]';
const answer = 'textarea[name="answer"]';
const attempts = "/api/writing/attempts";
const essay = "Cities should reserve their centres for pedestrians.";
const question = "Should cities ban cars? Give your opinion.";
const scope = ".ew-ielts-writing";
const choose = (index: number) =>
  cy
    .get(".setup .choice")
    .eq(index - 1)
    .click();
const own = () => cy.contains(".options button", "自带题目").click();
const begin = () => cy.get(".setup-action .primary").click();
const finish = () => {
  cy.get(".exam-header .primary").click();
  cy.get("dialog[open] footer .primary").click();
};
const fit = () =>
  cy.document().then((d) => {
    expect(d.documentElement.scrollWidth).to.be.lte(d.documentElement.clientWidth + 1);
  });
const typeAnswer = (text: string) => cy.get(answer).type(text, { delay: 0 });
// Keep the outage in effect until its warning is visible. A single dropped
// PUT may be transparently retried by the browser before fetch rejects.
function failWritesUntilRetry(url: string, selector: string) {
  let down = true;
  cy.intercept("PUT", url, (req) => {
    if (down) req.destroy();
    else req.continue();
  });
  return () => {
    cy.contains(selector, "重试保存")
      .should("be.visible")
      .then(() => {
        down = false;
      })
      .click();
  };
}
const saved = () => cy.get('.editor-footer [role="status"]').should("contain", "已保存");
const written = () => cy.get(".jr-status").should("contain", "已保存");
const task = (index: number) => cy.contains('[aria-label="切换作文"] button', "Task " + index).click();
const submit = (text: string) => cy.get("dialog[open] footer").contains("button", text).click();

describe("Web writing", () => {
  beforeEach(() => {
    cy.viewport(1440, 900);
    cy.task<{ account: { username: string; password: string } }>("resetDatabase", null, {
      timeout: 60000,
    }).then(({ account }) => loginTestAccount(account));
  });

  it("restores both tasks and locks the saved original", () => {
    cy.visit(start);
    cy.get(".choice")
      .should("have.length", 3)
      .each((el, i) => expect(el.text()).to.contain([20, 40, 60][i] + " 分钟"));
    choose(3);
    own();
    cy.get('[name="prompt"]').type("Summarise the data below.");
    begin();
    cy.get(".setup .error").should("be.visible");
    cy.get('[name="table"]').type("Town A: 15% in 2000, 25% in 2020.");
    task(2);
    own();
    cy.get('[name="prompt"]').type(question);
    cy.get('.setup-action [type="checkbox"]').should("not.be.checked");
    cy.screenshot("prepare-full-desktop");
    begin();
    cy.get(".exam-header .clock")
      .should("be.visible")
      .invoke("text")
      .should("match", /60:00|59:\d\d/);
    cy.get(answer).should("have.attr", "aria-label", "Task 1 作文正文");
    typeAnswer("It's well-known. " + "up ".repeat(147));
    cy.get(".editor-footer").should("contain", "还差 1 词");
    typeAnswer("once");
    cy.get(".editor-footer").should("contain", "已达要求");
    task(2);
    typeAnswer("car ".repeat(249));
    cy.get(".editor-footer").should("contain", "还差 1 词");
    typeAnswer("free");
    cy.get(".editor-footer").should("contain", "已达要求");
    saved();
    cy.request(attempts).its("body.data.active.end").as("deadline");
    cy.reload();
    cy.get(answer).should("have.value", "car ".repeat(249) + "free");
    cy.get("@deadline").then((end) => cy.request(attempts).its("body.data.active.end").should("equal", end));
    task(1);
    cy.get(answer).should("have.value", "It's well-known. " + "up ".repeat(147) + "once");
    cy.get(".source-pane").should("contain", "Town A");
    cy.get(".exam-header .primary").click();
    cy.get("dialog[open]").should("contain", "150 / 150").and("contain", "250 / 250");
    submit("继续写作");
    cy.get(answer).should("be.visible");
    finish();
    cy.get(".report .original").should("contain", "well-known");
    cy.get(".no-score").should("contain", "原稿已保存");
    cy.request(attempts).then(({ body }) => {
      expect(body.data.active).to.be.null;
      expect(body.data.rows).to.have.length(1);
      expect(body.data.rows[0].status).to.equal("saved");
    });
  });

  it("previews a chart and reads feedback after consent on tablet", () => {
    cy.request({
      method: "POST",
      url: "/api/admin/login",
      log: false,
      body: { username: "automation_admin", password: "AutomationAdmin123!" },
    });
    cy.request({
      method: "PUT",
      url: "/api/admin/ai-services/deepseek",
      log: false,
      body: { enabled: true, apiKey: "fixture-only-ai-key" },
    });
    cy.viewport(820, 1180);
    cy.visit(start);
    fit();
    cy.contains(".preview button", "生成题目").click();
    cy.get(".graph .bar").should("have.length", 8);
    cy.get('[name="topic"]').type("invalid-figure");
    cy.contains(".preview button", "换一题").click();
    cy.get('.preview [role="alert"]').should("contain", "已保留原题");
    cy.get(".graph .bar").should("have.length", 8);
    cy.request(attempts).its("body.data.active").should("be.null");
    choose(2);
    cy.contains(".preview button", "生成题目").click();
    cy.get(".preview .question").should("contain", "ban cars");
    choose(1);
    cy.get(".graph .bar").should("have.length", 8);
    cy.screenshot("prepare-tablet");
    begin();
    cy.get(".clock")
      .invoke("text")
      .should("match", /20:00|19:\d\d/);
    cy.get('.source-pane [aria-label="放大题图"]').click();
    cy.get("dialog[open] .graph").should("be.visible");
    cy.get('dialog[open] [aria-label="关闭"]').click();
    typeAnswer("The proportion in Eastbank increased from 20% to 50%.");
    saved();
    fit();
    cy.screenshot("exam-portrait");
    cy.viewport(1180, 820);
    cy.get(answer).should("have.value", "The proportion in Eastbank increased from 20% to 50%.");
    fit();
    cy.screenshot("exam-landscape");
    finish();
    cy.contains(".no-score button", "申请估分").click();
    submit("确认申请");
    cy.get(".criteria button", { timeout: 24000 }).should("have.length", 4).last().click();
    cy.get(".score-head").should("contain", "试用反馈");
    cy.get(".band").should("not.exist");
    cy.get(".comment").should("contain", "检查主谓一致");
    cy.get(".original .quote").should("contain", "Eastbank");
    cy.screenshot("feedback-landscape");
    cy.contains(".report-head button", "修改重写").click();
    cy.get(".exam .clock").should("not.exist");
    typeAnswer(" This was a substantial change.");
    finish();
    cy.get(".original").should("contain", "substantial");
    cy.request(attempts).then(({ body }) => {
      expect(body.data.rows).to.have.length(2);
      const original = body.data.rows.find((r: { rewrite: boolean }) => !r.rewrite);
      expect(original).not.to.have.property("score");
      cy.request(attempts + "/" + original.id)
        .its("body.data.answers.1")
        .should("not.contain", "substantial");
    });
  });

  it("keeps a self-supplied essay through a save failure and retry", () => {
    cy.visit(start);
    choose(2);
    own();
    cy.get("[name=prompt]").type(question);
    begin();
    cy.get(".clock")
      .invoke("text")
      .should("match", /40:00|39:\d\d/);
    const retry = failWritesUntilRetry("**/writing/attempts/*", ".editor-footer button");
    typeAnswer(essay);
    retry();
    saved();
    cy.get(answer).should("have.value", essay);
    finish();
    cy.get(".original").should("have.text", essay);
    cy.get(scope).should("contain", "原稿已保存");
  });

  it("keeps journal dates independent through navigation and deletion", () => {
    cy.visit(start);
    cy.contains(".ew-nav-link", "英文日记").click();
    cy.location("pathname").should("eq", journal);
    cy.get(entry).should("have.value", "");
    cy.request("/api/writing/journal").its("body.data.entries").should("be.empty");
    const body = "A walk after work.\n路上有雨。";
    cy.get(entry).type(body, { delay: 0 });
    written();
    cy.get(entry).should("have.focus");
    cy.reload();
    cy.get(entry).should("have.value", body);
    cy.get(entry).type("{end} Today.");
    written();
    cy.request("/api/writing/journal").its("body.data.entries").should("have.length", 1);
    cy.screenshot("journal-desktop");
    cy.get('[aria-label="前一天"]').click();
    cy.get(entry).should("have.value", "").type("A new day.");
    written();
    cy.contains("button", "回到今天").click();
    cy.get(entry).should("have.value", body + " Today.");
    cy.viewport(820, 1180);
    fit();
    cy.screenshot("journal-tablet");
    cy.viewport(1180, 820);
    cy.get(entry).should("have.value", body + " Today.");
    cy.get(".jr-delete").click();
    cy.get("dialog[open] .jr-btn").first().click();
    cy.get(entry).should("have.value", body + " Today.");
    cy.get(".jr-delete").click();
    cy.get("dialog[open] .danger").click();
    cy.get(entry).should("have.value", "");
    cy.reload();
    cy.get(entry).should("have.value", "");
    cy.request("/api/writing/journal").its("body.data.entries").should("have.length", 1);
  });
  it("retains a journal edit across interruption and conflicting writes", () => {
    cy.visit(journal);
    const retry = failWritesUntilRetry("**/writing/journal/*", "button");
    cy.get(entry).type("First version");
    retry();
    written();
    cy.request("/api/writing/journal").then(({ body }) => {
      const row = body.data.entries[0];
      cy.request("PUT", "/api/writing/journal/" + row.date, {
        version: row.version,
        title: "",
        body: "More recent version",
      });
    });
    cy.get(entry).type(" locally");
    cy.get(".jr-error").should("contain", "其他页面");
    cy.get(entry).should("have.value", "First version locally");
    cy.contains("summary", "查看最新版本").click();
    cy.get(".jr-error").should("contain", "More recent version");
    cy.reload();
    cy.get(entry).should("have.value", "More recent version");
  });
  it("validates own figures and isolates the attached original", () => {
    cy.visit(start);
    own();
    const file = '[aria-label="选择题图"]';
    cy.get("[name=prompt]").type("Compare the proportions for East and West.");
    cy.get(file).selectFile(
      { contents: Cypress.Buffer.from("invalid"), fileName: "broken.png", mimeType: "image/png" },
      { force: true },
    );
    cy.get(".custom [role=alert]").should("contain", "无法读取");
    begin();
    cy.request(attempts).its("body.data.active").should("be.null");
    const chart = document.createElement("canvas");
    chart.width = 420;
    chart.height = 200;
    const paint = chart.getContext("2d")!;
    paint.fillStyle = "#ffffff";
    paint.fillRect(0, 0, 420, 200);
    paint.fillStyle = "#1c457f";
    paint.font = "20px sans-serif";
    paint.fillText("Bus use in 2020", 20, 26);
    paint.fillText("East 20%", 25, 70);
    paint.fillText("West 50%", 25, 120);
    paint.fillRect(130, 50, 100, 25);
    paint.fillRect(130, 100, 250, 25);
    const upload = () =>
      cy
        .get(file)
        .selectFile(
          {
            contents: Cypress.Buffer.from(chart.toDataURL().split(",")[1], "base64"),
            fileName: "figure.png",
            mimeType: "image/png",
          },
          { force: true },
        );
    upload();
    cy.get(".custom img").should("be.visible");
    cy.get("[aria-label=移除题图]").click();
    cy.get(".custom img").should("not.exist");
    upload();
    cy.get(".custom img").should("be.visible");
    cy.contains("button", "预览题目与材料").click();
    cy.get("dialog[open] img").should("be.visible");
    cy.get("dialog[open] [aria-label=关闭]").click();
    begin();
    cy.get(".source-pane img").should("be.visible");
    typeAnswer("Bus use in the west was higher than in the east.");
    saved();
    cy.reload();
    cy.get(".source-pane img").should("be.visible");
    finish();
    cy.get(".no-score").should("contain", "无法批改小作文");
    cy.request(attempts).then(({ body }) => {
      const id = body.data.rows[0].id;
      const url = attempts + "/" + id;
      cy.request(url)
        .its("body.data.qs.1.img")
        .should("match", /^data:image\/webp/);
      cy.contains("button", "删除记录").click();
      submit("取消");
      cy.request(url).its("body.data.id").should("equal", id);
      loginTestAccount({ username: "automation_other", password: "Automation123!" });
      cy.request({ url, failOnStatusCode: false }).its("status").should("eq", 404);
      loginTestAccount({ username: "automation_learner", password: "Automation123!" });
      cy.visit(start + "?attempt=" + id);
      cy.contains("button", "删除记录").click();
      submit("确认删除");
      cy.get(".setup").should("be.visible");
      cy.request({ url, failOnStatusCode: false }).its("status").should("eq", 404);
    });
  });

  it("rejects a deleted version and keeps journal dates private across accounts", () => {
    const url = "/api/writing/journal/2024-08-12";
    const note = { title: "", body: "Private walk", version: 0 };
    cy.request("PUT", url, note);
    cy.request("DELETE", url + "?version=1");
    cy.request("PUT", url, { ...note, body: "Replacement", version: 2 });
    cy.request({ url, method: "PUT", body: { ...note, version: 1 }, failOnStatusCode: false })
      .its("status")
      .should("eq", 409);
    loginTestAccount({ username: "automation_other", password: "Automation123!" });
    cy.request(url).its("body.data.body").should("eq", "");
    cy.request("/api/writing/journal").its("body.data.entries").should("be.empty");
    cy.request({ url: url + "?version=3", method: "DELETE", failOnStatusCode: false })
      .its("status")
      .should("not.eq", 200);
    cy.visit(journal);
    cy.get(entry).should("have.value", "");
    cy.get(".jr-history-item").should("not.exist");
    loginTestAccount({ username: "automation_learner", password: "Automation123!" });
    cy.request(url).its("body.data.body").should("eq", "Replacement");
  });
});
