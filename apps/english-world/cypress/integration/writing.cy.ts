import { loginTestAccount } from "./login-test-account";

const start = "/englishWorld/ielts-writing";
const journal = "/englishWorld/journal";
const entry = '[role="textbox"][aria-label="日记正文"]';
const journalApi = "/api/writing/journal";
const todayUrl = () => {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return journalApi + "/" + [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join("-");
};
const editorReady = () => cy.get(entry).should("have.attr", "contenteditable", "true");
const paragraphs = (body: string) =>
  cy.get(entry).should((el) => {
    expect(Array.from(el[0].querySelectorAll("p"), (p) => p.textContent)).to.deep.equal(body.split("\n"));
  });
// Use the native selection, including nested marks, rather than accessing editor internals.
// Synthetic Shift+Arrow keyboard events do not extend the DOM selection in Electron.
function selectJournalWord(selector: string, word: string, index = 0) {
  cy.get(entry).then((el) => el[0].focus());
  cy.get(entry + " " + selector).eq(index).then(([block]) => {
    const doc = block.ownerDocument;
    const walker = doc.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      const text = current.textContent || "";
      const start = text.indexOf(word);
      if (start >= 0) {
        const range = doc.createRange();
        range.setStart(current, start);
        range.setEnd(current, start + word.length);
        const selection = doc.getSelection()!;
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      }
      current = walker.nextNode();
    }
    throw new Error("Missing word: " + word);
  });
  cy.document().should((doc) => expect(doc.getSelection()?.toString()).to.equal(word));
}
const tool = (label: string) => cy.get('button[aria-label="' + label + '"]').click();
function pngFixture() {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 150;
  const paint = canvas.getContext("2d")!;
  paint.fillStyle = "#245ba1";
  paint.fillRect(0, 0, 320, 150);
  paint.fillStyle = "#ffffff";
  paint.font = "bold 22px sans-serif";
  paint.fillText("Morning walk", 40, 78);
  return {
    contents: Cypress.Buffer.from(canvas.toDataURL().split(",")[1], "base64"),
    fileName: "walk.png",
    mimeType: "image/png",
  };
}
const textFixture = {
  contents: Cypress.Buffer.from("After the rain.\nI took the long way home."),
  fileName: "walk-notes.txt",
  mimeType: "text/plain",
};
function addFile(file: typeof textFixture, label = "选择附件") {
  return cy.get('input[type=file][aria-label="' + label + '"]').selectFile(file, { force: true });
}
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
const written = () => cy.get(".jr-status").should((el) => expect(el.text().trim()).to.equal("已保存"));
const task = (index: number) => cy.contains('[aria-label="切换作文"] button', "Task " + index).click();
const submit = (text: string) => cy.get("dialog[open] footer").contains("button", text).click();

describe("Web writing", () => {
  function enableLocalWritingProvider() {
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
  }
  const suggest = journalApi + "/suggestions";
  const hint = "dialog.jr-hint[open]";
  const road = "We followed a 曲折 road.";
  const year = "The past year was full of 曲折.";
  const openHint = (index: number, sentence: string) => {
    cy.get(entry + " [data-jr-word]").eq(index).click();
    cy.get(hint + " .jr-hint-quote").should("have.text", sentence);
    cy.get(hint + " mark").should("have.text", "曲折");
    cy.get(hint).should("contain", "AI 服务商可能保留").and("contain", "标题、其他句子和附件不会发送");
  };
  const fetchHint = (sentence: string, expected: string) => {
    cy.contains(hint + " button", "获取建议").click();
    cy.wait("@suggestion").then(({ request, response }) => {
      const start = sentence.indexOf("曲折");
      expect(request.headers["x-requested-with"]).to.match(/^journal\/\d+$/);
      expect(request.body).to.deep.equal({ sentence, start, end: start + 2 });
      expect(response?.statusCode).to.equal(200);
      expect(response?.headers["cache-control"]).to.contain("no-store");
    });
    cy.get(hint + " .jr-hint-reason").should("contain", sentence === road ? "道路" : "经历");
    cy.get(hint + " .jr-hint-sample").should("have.text", sentence.replace("曲折", expected));
  };
  // A real API counter in the disposable database catches background calls
  // from the server, not just requests made directly by the browser.
  const aiCalls = (count: number) =>
    cy.request({ url: "/api/admin/ai-services", log: false }).then(({ body }) => {
      const row = body.data.usage.find((item: { provider: string }) => item.provider === "deepseek");
      expect(Number(row?.requests ?? 0)).to.equal(count);
    });
  const openOnPhone = () => {
    cy.viewport(390, 844);
    cy.visit("/mobile/tools");
    cy.contains("a", "英文日记").click();
    cy.location("pathname").should("eq", "/mobile/tools/journal");
  };
  const proofread = journalApi + "/proofread";
  const panel = "[data-journal-proofread]";
  const walk = "Yesterday,I go for a walk.";
  const bridge = "We stoped on the bridge.";
  const home = "We returned back home.";
  const clean = "No issues here.";
  const openCheck = () => cy.contains("button", "AI 检查").click();
  const checkButton = (text: string) => cy.contains(panel + " button", text);
  const preview = (text: string, scope: "sentence" | "body" = "sentence") => {
    checkButton(scope === "sentence" ? "当前句" : "整篇正文").should("have.attr", "aria-pressed", "true");
    cy.get(panel + " blockquote").should("have.text", text);
    cy.get(panel).should("contain", "服务商可能保留").and("contain", "图注").and("contain", "附件");
  };
  const observeChecks = () => {
    enableLocalWritingProvider();
    cy.intercept("POST", proofread).as("proofread");
    cy.intercept("POST", suggest).as("wordHint");
  };
  const checkCount = (count: number) => {
    cy.get("@wordHint.all").should("have.length", 0);
    cy.get("@proofread.all").should("have.length", count);
    aiCalls(count);
  };
  const sendCheck = (scope: "sentence" | "body", text: string, changes: string[][], isPartial = false) => {
    preview(text, scope);
    checkButton(scope === "sentence" ? "发送本句并检查" : "发送正文并检查").click();
    cy.wait("@proofread").then(({ request, response }) => {
      expect(request.headers["x-requested-with"]).to.match(/^journal\/\d+$/);
      expect(request.body).to.deep.equal({ scope, text });
      expect(response?.statusCode).to.equal(200);
      expect(response?.headers["cache-control"]).to.contain("no-store");
      const { issues, partial } = response?.body.data;
      expect(partial).to.equal(isPartial);
      expect(issues).to.have.length(changes.length);
      changes.forEach(([kind, original, replacement], i) => {
        const issue = issues[i];
        expect(issue).to.include({ kind, original, replacement });
        expect(text.slice(issue.start, issue.end)).to.equal(original);
        expect(issue.reason).to.match(/\p{Script=Han}/u);
      });
    });
  };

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
      expect(body.data.active).to.equal(null);
      expect(body.data.rows).to.have.length(1);
      expect(body.data.rows[0].status).to.equal("saved");
    });
  });

  it("previews a chart and reads feedback after consent on tablet", () => {
    enableLocalWritingProvider();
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
    editorReady();
    paragraphs("");
    cy.request("/api/writing/journal").its("body.data.entries").should("be.empty");
    const body = "A walk after work.\n路上有雨。";
    cy.get(entry).type(body.replace("\n", "{enter}"), { delay: 0 });
    written();
    cy.get(entry).should("have.focus");
    cy.reload();
    paragraphs(body);
    cy.get(entry).type("{moveToEnd} Today.");
    written();
    cy.request("/api/writing/journal").its("body.data.entries").should("have.length", 1);
    cy.screenshot("journal-desktop");
    cy.get('[aria-label="前一天"]').click();
    editorReady();
    paragraphs("");
    cy.get(entry).type("A new day.");
    written();
    cy.contains("button", "回到今天").click();
    paragraphs(body + " Today.");
    cy.viewport(820, 1180);
    fit();
    cy.screenshot("journal-tablet");
    cy.viewport(1180, 820);
    paragraphs(body + " Today.");
    cy.get(".jr-delete").click();
    cy.get("dialog[open] .jr-btn").first().click();
    paragraphs(body + " Today.");
    cy.get(".jr-delete").click();
    cy.get("dialog[open] .danger").click();
    editorReady();
    paragraphs("");
    cy.reload();
    editorReady();
    paragraphs("");
    cy.request("/api/writing/journal").its("body.data.entries").should("have.length", 1);
  });
  it("retains a journal edit across interruption and conflicting writes", () => {
    cy.visit(journal);
    const retry = failWritesUntilRetry("**/writing/journal/*", "button");
    editorReady();
    cy.get(entry).type("First version");
    retry();
    written();
    cy.request("/api/writing/journal").then(({ body }) => {
      const row = body.data.entries[0];
      cy.request("PUT", "/api/writing/journal/" + row.date, {
        version: row.version,
        title: "",
        body: "More recent version",
        format: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "More recent version" }] }],
        },
      });
    });
    cy.get(entry).type("{moveToEnd} locally");
    cy.get(".jr-error").should("contain", "其他页面");
    paragraphs("First version locally");
    cy.contains("summary", "查看最新版本").click();
    cy.get(".jr-error").should("contain", "More recent version");
    cy.reload();
    paragraphs("More recent version");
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
      cy.get(file).selectFile(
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
    editorReady();
    paragraphs("");
    cy.get(".jr-history-item").should("not.exist");
    loginTestAccount({ username: "automation_learner", password: "Automation123!" });
    cy.request(url).its("body.data.body").should("eq", "Replacement");
  });
  it("round trips rich text and preserves legacy journal characters", () => {
    const url = todayUrl();
    const legacy = "Morning **walk** <day> & 雨。\n\nAn early start";
    cy.request("PUT", url, { body: legacy, title: "", version: 0 });
    cy.visit(journal);
    editorReady();
    paragraphs(legacy);
    cy.get(entry).find("strong,day").should("not.exist");
    cy.get('[aria-label="日记标题（可选）"]').should("not.exist");
    tool("添加标题");
    cy.get('[aria-label="日记标题（可选）"]').type("A quiet start{enter}");
    cy.get(entry).should("have.focus");
    written();
    cy.get(entry).click().type("{selectall}");
    tool("加粗");
    cy.get(entry).find("strong").should("contain", "**walk**");
    tool("高亮");
    cy.get(entry).find("mark").should("contain", "An early start");
    tool("撤销");
    cy.get(entry).find("mark").should("not.exist");
    tool("重做");
    cy.get(entry).find("mark").should("contain", "An early start");
    selectJournalWord("p:last-child", "start");
    cy.get('select[aria-label="段落样式"]').select("小标题");
    cy.get(entry).find("h2").should("have.text", "An early start");
    cy.get(".jr-count").should("contain", "6 词");
    written();
    cy.request(url).then(({ body }) => {
      const draft = body.data;
      expect(draft.body).to.equal(legacy);
      expect(draft.title).to.equal("A quiet start");
      expect(draft.format.type).to.equal("doc");
      expect(draft.version).to.be.at.least(3);
      // A legacy client with the latest optimistic version must not strip formatting.
      cy.request({
        method: "PUT",
        url,
        body: { body: "Overwrite", title: "", version: draft.version },
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 409);
    });
    cy.reload();
    editorReady();
    cy.get('[aria-label="日记标题（可选）"]').should("have.value", "A quiet start");
    cy.get(entry).find("strong").should("contain", "Morning **walk** <day> & 雨。");
    cy.get(entry).find("h2 mark").should("have.text", "An early start");
    cy.viewport(820, 1180);
    selectJournalWord("h2", "start");
    tool("斜体");
    cy.get(entry).find("em").should("have.text", "start");
    written();
    tool("前一天");
    paragraphs("");
    cy.contains("button", "回到今天").click();
    cy.get(entry).find("em").should("have.text", "start");
    cy.screenshot("journal-format");
    cy.viewport(1440, 900);
    cy.get(".jr-calendar").should("be.visible");
    tool("专注写作");
    cy.get(".jr-calendar").should("not.be.visible");
    tool("退出专注");
    cy.get(".jr-calendar").should("be.visible");
    cy.get(entry).find("em").should("have.text", "start");
    fit();
  });

  it("persists paragraphs and ordered list without counting the markers", () => {
    cy.visit(journal);
    editorReady();
    cy.get(entry).type("A walk at noon");
    tool("项目列表");
    cy.get(entry + " ul li").should("have.text", "A walk at noon");
    tool("编号列表");
    cy.get(entry + " ol li").should("have.text", "A walk at noon");
    selectJournalWord("ol li", "noon");
    tool("下划线");
    cy.get(entry + " ol li u").should("have.text", "noon");
    written();
    cy.reload();
    editorReady();
    cy.get(entry + " ol li u").should("have.text", "noon");
    cy.get(".jr-count").should("contain", "4 词");
    cy.request(todayUrl()).its("body.data.body").should("equal", "A walk at noon");
  });
  it("embeds private journal files and keeps captions across reload", () => {
    const url = todayUrl();
    const caption = "Morning walk 河畔";
    cy.viewport(820, 1180);
    cy.visit(journal);
    editorReady();
    cy.get(entry).type("There was rain today.");
    written();
    addFile({
      contents: Cypress.Buffer.from("broken"),
      fileName: "wrong.exe",
      mimeType: "application/octet-stream",
    });
    cy.get(".jr-paper [role=alert]").should("contain", "格式");
    cy.get(entry).should("contain", "There was rain today.");
    cy.get('input[aria-label="选择图片"]').then((input) => {
      // Build the bytes in the test tab. Nothing oversized should reach the server.
      const node = input[0] as HTMLInputElement;
      const win = node.ownerDocument.defaultView!;
      const drop = new win.DataTransfer();
      drop.items.add(new win.File([new Uint8Array(10 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }));
      node.files = drop.files;
      node.dispatchEvent(new win.Event("change", { bubbles: true }));
    });
    cy.get(".file-status[role=alert]").should("contain", "10 MB");
    cy.get(entry).should("contain", "There was rain today.");
    addFile(pngFixture(), "选择图片");
    cy.get(entry + " img")
      .first()
      .should("be.visible")
      .and((el) => {
        expect((el[0] as HTMLImageElement).naturalWidth).to.equal(320);
        expect((el[0] as HTMLImageElement).naturalHeight).to.equal(150);
      });
    cy.get('[aria-label="图片说明"]').type(caption);
    written();
    addFile(textFixture);
    cy.get(entry).should("contain", textFixture.fileName);
    written();
    cy.request(url).its("body.data.format.content").as("layout");
    cy.reload();
    editorReady();
    cy.get('[aria-label="图片说明"]').should("have.value", caption);
    cy.get(".jr-count").should("contain", "4 词");
    cy.get(entry).should("contain", "There was rain today.").and("contain", textFixture.fileName);
    cy.get(entry + " figure").then((image) => {
      cy.get(entry + " .file-line").should((file) => {
        expect(file[0].getBoundingClientRect().top).to.be.greaterThan(image[0].getBoundingClientRect().bottom);
      });
    });
    cy.get(entry + " img")
      .first()
      .should("be.visible");
    cy.screenshot("journal-files-portrait");
    tool("查看大图");
    cy.get("dialog[open] img").should("be.visible");
    tool("关闭图片预览");
    cy.viewport(1180, 820);
    fit();
    cy.get('[aria-label="图片说明"]').should("have.value", caption);
    cy.get("figcaption").then((caption) => {
      cy.get(".file-line").should((card) => {
        const top = card[0].getBoundingClientRect();
        const bottom = caption[0].getBoundingClientRect();
        expect(
          top.top >= bottom.bottom || top.bottom <= bottom.top,
          "caption and file do not overlap",
        ).to.equal(true);
      });
    });
    cy.get(".jr-history-list").should("not.contain", caption).and("not.contain", textFixture.fileName);
    cy.screenshot("journal-files-landscape");
    cy.request(url).then(({ body }) => {
      expect(body.data.assets).to.have.length(2);
      cy.get("@layout").should("deep.equal", body.data.format.content);
      expect(body.data.body.trim()).to.equal("There was rain today.");
      expect(JSON.stringify(body.data.format)).not.to.match(/https?:|data:image|blob:/);
      const file = body.data.assets.find((x: { name: string }) => x.name === textFixture.fileName);
      expect(file.type).to.equal("text/plain");
      expect(file.size).to.equal(textFixture.contents.length);
      const assetUrl = url + "/assets/" + file.id;
      cy.request({ url: assetUrl, encoding: "binary" }).then((res) => {
        expect(res.headers["cache-control"]).to.contain("no-store");
        expect(res.body).to.equal(textFixture.contents.toString());
      });
    });
    cy.get('button[aria-label="移除 walk.png"]').click();
    cy.contains("dialog[open] button", "确认移除").click();
    cy.get(entry + " img").should("not.exist");
    written();
    tool("撤销");
    written();
    cy.get(entry + " img")
      .first()
      .should("be.visible")
      .and((el) => expect((el[0] as HTMLImageElement).naturalWidth).to.equal(320));
    cy.get('[aria-label="下载 walk-notes.txt"]').click();
    cy.readFile(Cypress.config("downloadsFolder") + "/" + textFixture.fileName, "utf8").should(
      "eq",
      textFixture.contents.toString(),
    );
  });

  it("denies foreign journal attachments and revokes removed or deleted files", () => {
    const url = todayUrl();
    cy.visit(journal);
    editorReady();
    addFile(textFixture);
    cy.get(entry).should("contain", textFixture.fileName);
    cy.get(".jr-status").should("contain", "正文");
    cy.request(journalApi).its("body.data.entries").should("be.empty");
    cy.get(entry + " p")
      .last()
      .click();
    cy.get(entry).type("A private afternoon.");
    cy.get(entry).should("contain", textFixture.fileName);
    written();
    cy.request(url).then(({ body }) => {
      const saved = body.data;
      const id = saved.assets[0].id;
      const assetUrl = url + "/assets/" + id;
      const deny = () => cy.request({ url: assetUrl, failOnStatusCode: false }).its("status").should("eq", 404);
      cy.request(assetUrl).its("status").should("eq", 200);
      cy.request({ url: journalApi + "/2024-08-12/assets/" + id, failOnStatusCode: false })
        .its("status")
        .should("eq", 404);
      cy.request(journalApi).then(({ body }) => {
        const json = JSON.stringify(body.data);
        expect(json).not.to.contain(textFixture.fileName);
        expect(json).not.to.contain(id);
      });
      loginTestAccount({ username: "automation_other", password: "Automation123!" });
      deny();
      cy.request({
        url,
        method: "PUT",
        body: { body: saved.body, format: saved.format, version: 0 },
        failOnStatusCode: false,
      })
        .its("status")
        .should("be.oneOf", [400, 403, 404, 409]);
      cy.request(journalApi).its("body.data.entries").should("be.empty");
      loginTestAccount({ username: "automation_learner", password: "Automation123!" });
      cy.reload();
      editorReady();
      tool("移除 walk-notes.txt");
      cy.contains("dialog[open] button", "取消").click();
      cy.get(entry).should("contain", textFixture.fileName);
      tool("移除 walk-notes.txt");
      cy.contains("dialog[open] button", "确认移除").click();
      cy.get(entry).should("not.contain", textFixture.fileName).and("contain", "A private afternoon.");
      written();
      deny();
      tool("撤销");
      cy.get(entry).should("contain", textFixture.fileName);
      written();
      cy.request(assetUrl).its("status").should("eq", 200);
      cy.get(".jr-delete").click();
      cy.contains("dialog[open] button", "确认删除").click();
      paragraphs("");
      cy.get('button[aria-label="撤销"]').should("be.disabled");
      deny();
      cy.request({
        url,
        method: "PUT",
        body: { body: saved.body, format: saved.format, version: saved.version },
        failOnStatusCode: false,
      })
        .its("status")
        .should("eq", 409);
      cy.request(journalApi).its("body.data.entries").should("be.empty");
    });
  });

  it("previews privately and sends only the confirmed journal sentence", () => {
    enableLocalWritingProvider();
    cy.intercept("POST", suggest).as("suggestion");
    cy.visit(journal);
    editorReady();
    const body = road + " " + year + "\nI felt very tired.";
    tool("添加标题");
    cy.get('[aria-label="日记标题（可选）"]').type("Synthetic private heading{enter}");
    cy.get(entry).type(body.replace("\n", "{enter}"), { delay: 0 });
    written();
    cy.get(hint).should("not.exist");
    cy.reload();
    editorReady();
    paragraphs(body);
    selectJournalWord("p:last-child", "very tired");
    cy.contains("button", "AI 用词").click();
    cy.get(hint + " mark").should("have.text", "very tired");
    cy.contains(hint + " button", "取消").click();
    openHint(0, road);
    cy.contains(hint + " button", "取消").click();
    cy.get("@suggestion.all").should("have.length", 0);
    aiCalls(0);
    openHint(0, road);
    fetchHint(road, "winding");
    cy.screenshot("journal-word-suggestion-desktop");
    cy.get(hint + " .jr-hint-results button").first().click();
    paragraphs(body.replace("曲折", "winding"));
    written();
    tool("撤销");
    paragraphs(body);
    written();
    openHint(1, year);
    fetchHint(year, "twists and turns");
    cy.get(hint + " .jr-hint-results button").first().click();
    const changed = body.replace(year, year.replace("曲折", "twists and turns"));
    paragraphs(changed);
    written();
    cy.request(todayUrl()).its("body.data").should("include", { title: "Synthetic private heading", body: changed });
    cy.reload();
    paragraphs(changed);
    cy.get("@suggestion.all").should("have.length", 2);
    aiCalls(2);
  });

  it("requires fresh journal consent after a failed suggestion", () => {
    enableLocalWritingProvider();
    cy.intercept("POST", suggest).as("suggestion");
    cy.visit(journal);
    editorReady();
    cy.get(entry).type("I felt very tired.", { delay: 0 });
    written();
    selectJournalWord("p:first-child", "very tired");
    cy.contains("button", "AI 用词").click();
    cy.get(hint + " .jr-hint-warning").should("contain", "全部正文");
    cy.contains(hint + " button", "获取建议").click();
    cy.wait("@suggestion").then(({ request, response }) => {
      expect(request.body).to.deep.equal({ sentence: "I felt very tired.", start: 7, end: 17 });
      expect(response?.statusCode).to.equal(503);
      expect(JSON.stringify(response?.body)).not.to.contain("tired");
    });
    cy.contains(hint + " button", "重试").click();
    cy.get(hint + " .jr-hint-warning").should("contain", "全部正文");
    cy.contains(hint + " button", "取消").click();
    cy.get("@suggestion.all").should("have.length", 1);
    aiCalls(1);
    cy.request(todayUrl()).its("body.data.body").should("equal", "I felt very tired.");
  });

  it("rejects private fields, crossed sentences and another journal owner before AI dispatch", () => {
    enableLocalWritingProvider();
    cy.intercept("GET", todayUrl()).as("loadDay");
    cy.visit(journal);
    editorReady();
    cy.wait("@loadDay").then(({ request }) => {
      const owner = String(request.headers["x-requested-with"]);
      expect(owner).to.match(/^journal\/\d+$/);
      const base = { sentence: road, start: 14, end: 16 };
      const deny = (body: object, status: number, account = owner) => {
        cy.request({
          url: suggest,
          method: "POST",
          headers: { "X-Requested-With": account },
          body,
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status).to.equal(status);
          expect(JSON.stringify(res.body)).not.to.contain("曲折").and.not.to.contain("PRIVATE");
        });
      };
      deny({ ...base, title: "PRIVATE" }, 400);
      deny({ ...base, body: "PRIVATE" }, 400);
      deny({ ...base, date: "2024-01-01" }, 400);
      deny({ ...base, assets: [{ caption: "PRIVATE" }] }, 400);
      deny({ ...base, sentence: road + " " + year }, 400);
      deny({ ...base, end: 900 }, 400);
      deny(base, 401, "journal/0");
      deny(base, 401, "XMLHttpRequest");
    });
    aiCalls(0);
    cy.request(journalApi).its("body.data.entries").should("be.empty");
  });

  it("continues a desktop journal from mobile tools and saves a confirmed replacement", () => {
    enableLocalWritingProvider();
    cy.intercept("POST", suggest).as("suggestion");
    cy.visit(journal);
    editorReady();
    cy.get(entry).type(road + "{enter}{enter}The lake was quiet.", { delay: 0 });
    written();
    openOnPhone();
    editorReady();
    const body = road + "\n\nThe lake was quiet.";
    paragraphs(body);
    openHint(0, road);
    fetchHint(road, "winding");
    fit();
    cy.screenshot("journal-word-suggestion-phone");
    cy.get(hint + " .jr-hint-results button").first().click();
    const changed = body.replace("曲折", "winding");
    paragraphs(changed);
    tool("撤销");
    paragraphs(body);
    tool("重做");
    paragraphs(changed);
    cy.get(entry + " p").last().click().type("{moveToEnd} We stayed.", { delay: 0 });
    cy.get('[aria-label="返回工具"]').click();
    cy.location("pathname").should("eq", "/mobile/tools");
    cy.request(todayUrl()).its("body.data.body").should("equal", changed + " We stayed.");
    cy.viewport(1440, 900);
    cy.visit(journal);
    editorReady();
    paragraphs(changed + " We stayed.");
    aiCalls(1);
  });

  it("keeps a formatted journal and attachment read-only on mobile web", () => {
    cy.visit(journal);
    editorReady();
    cy.get(entry).type(road, { delay: 0 });
    selectJournalWord("p:first-child", "followed");
    tool("加粗");
    cy.get(entry + " strong").should("contain", "followed");
    written();
    cy.get(entry).type("{moveToEnd}");
    addFile(textFixture);
    cy.get(entry).should("contain", textFixture.fileName);
    written();
    cy.request(todayUrl()).its("body.data").as("richBefore");
    cy.intercept("PUT", todayUrl()).as("phoneWrite");
    openOnPhone();
    cy.contains(".jr-readonly", "请在电脑或 iPad 上编辑").should("be.visible");
    cy.get(entry).should("have.attr", "contenteditable", "false");
    cy.contains("button", "AI 用词").should("be.disabled");
    cy.contains("button", "AI 检查").should("be.disabled");
    cy.get(".jr-delete").should("not.exist");
    cy.get('[aria-label="返回工具"]').click();
    cy.location("pathname").should("eq", "/mobile/tools");
    cy.get("@phoneWrite.all").should("have.length", 0);
    cy.get("@richBefore").then((before) => {
      cy.request(todayUrl()).its("body.data").should("deep.equal", before);
    });
    cy.viewport(1440, 900);
    cy.visit(journal);
    editorReady();
    cy.get(entry + " strong").should("contain", "followed");
    cy.get(entry).should("contain", textFixture.fileName);
  });

  it("checks only the confirmed duplicate sentence and preserves its marks and image", () => {
    observeChecks();
    cy.visit(journal);
    editorReady();
    tool("添加标题");
    cy.get('[aria-label="日记标题（可选）"]').type("Private title{enter}");
    cy.get(entry).type([bridge, bridge, clean].join("{enter}"), { delay: 0 });
    written();
    addFile(pngFixture(), "选择图片");
    cy.get('[aria-label="图片说明"]').type("Private caption");
    written();
    // Uploading a photo can insert an asset and an empty text block before
    // the first sentence. Count only the two direct text paragraphs.
    const pair = '> p:contains("on the bridge.")';
    const selectSecond = () => {
      cy.get(entry + " " + pair).should("have.length", 2);
      selectJournalWord(pair, "stoped", 1);
    };
    selectSecond();
    tool("加粗");
    cy.get(entry + " strong").should("have.text", "stoped");
    written();
    cy.reload();
    editorReady();
    selectSecond();
    openCheck();
    preview(bridge);
    checkButton("整篇正文").click();
    cy.get(panel + " blockquote").should("contain", clean).and("not.contain", "Private").and("not.contain", "walk.png");
    checkButton("取消").click();
    cy.get(panel).should("not.exist");
    selectSecond();
    openCheck();
    preview(bridge);
    checkCount(0);
    sendCheck("sentence", bridge, [["spelling", "stoped", "stopped"]]);
    cy.get(panel).should("contain", "拼写").and("contain", bridge.replace("stoped", "stopped"));
    checkButton("采纳").click();
    cy.get(entry + " strong").should("have.text", "stopped");
    written();
    checkButton("预览下一句").click();
    preview(clean);
    checkButton("取消").click();
    cy.reload();
    editorReady();
    cy.get(entry + " " + pair).first().should("have.text", bridge);
    cy.get(entry + " " + pair).eq(1).should("have.text", bridge.replace("stoped", "stopped"));
    cy.get(entry + " > p").should("contain", clean);
    cy.get(entry + " strong").should("have.text", "stopped");
    cy.get('[aria-label="图片说明"]').should("have.value", "Private caption");
    cy.get(entry + " img").should("be.visible");
    cy.get('[aria-label="日记标题（可选）"]').should("have.value", "Private title");
    checkCount(1);
  });

  it("checks an explicitly previewed body once and remaps each correction after undo", () => {
    observeChecks();
    cy.visit(journal);
    editorReady();
    const body = [walk, "", bridge, home].join("\n");
    tool("添加标题");
    cy.get('[aria-label="日记标题（可选）"]').type("Private title{enter}");
    cy.get(entry).type("Private heading{enter}" + body.replaceAll("\n", "{enter}"), { delay: 0 });
    selectJournalWord("p:first-child", "heading");
    cy.get('select[aria-label="段落样式"]').select("小标题");
    cy.get(entry + " h2").should("have.text", "Private heading");
    written();
    selectJournalWord("p:last-child", "returned");
    openCheck();
    preview(home);
    checkButton("整篇正文").click();
    preview(body, "body");
    cy.screenshot("journal-check-body-preview");
    checkCount(0);
    sendCheck("body", body, [
      ["format", ",", ", "],
      ["grammar", "go", "went"],
      ["spelling", "stoped", "stopped"],
      ["style", "returned back", "returned"],
    ]);
    cy.get(panel).should("contain", "格式").and("contain", "Yesterday, I go for a walk.");
    cy.get(panel + ' [aria-label="下一处"]').click();
    cy.get(panel).should("contain", "语法").and("contain", "过去").and("contain", "Yesterday,I went for a walk.");
    cy.get(entry + " .jp-active").should("have.text", "go");
    cy.get(panel + " del").should("have.text", "go");
    cy.get(panel + " ins").first().should("have.text", "went");
    cy.get(panel + ' [aria-label="上一处"]').click();
    paragraphs(body);
    checkButton("采纳").click();
    const spaced = body.replace(",", ", ");
    paragraphs(spaced);
    cy.get(panel).should("contain", "Yesterday, I went for a walk.");
    cy.screenshot("journal-check-correction");
    checkButton("采纳").click();
    const past = spaced.replace("go", "went");
    paragraphs(past);
    checkButton("撤销").click();
    paragraphs(spaced);
    cy.get(panel + " del").should("have.text", "go");
    checkButton("采纳").click();
    paragraphs(past);
    cy.get(panel + " del").should("have.text", "stoped");
    checkButton("采纳").click();
    const changed = past.replace("stoped", "stopped");
    paragraphs(changed);
    cy.get(panel).should("contain", "可以保留").and("contain", "We returned home.");
    checkButton("忽略").click();
    checkButton("返回日记").click();
    written();
    cy.reload();
    editorReady();
    paragraphs(changed);
    cy.get(entry + " h2").should("have.text", "Private heading");
    selectJournalWord("p:last-child", "returned");
    openCheck();
    preview(home);
    checkButton("取消").click();
    checkCount(1);
  });

  it("reviews a full entry from mobile tools and syncs just the accepted change", () => {
    observeChecks();
    const body = bridge + "\n" + home;
    cy.request("PUT", todayUrl(), { title: "Private title", body, version: 0 });
    openOnPhone();
    editorReady();
    paragraphs(body);
    selectJournalWord("p:first-child", "stoped");
    openCheck();
    preview(bridge);
    checkButton("整篇正文").click();
    cy.viewport(320, 568);
    preview(body, "body");
    fit();
    cy.get(panel).should("have.length", 1);
    cy.contains(panel + " .jp-consent", "服务商可能保留").should("be.visible");
    checkButton("发送正文并检查").should("be.visible");
    // A fixed bottom sheet must not be stitched into a long page twice.
    cy.screenshot("journal-check-small-consent", { capture: "viewport" });
    checkCount(0);
    cy.viewport(390, 844);
    sendCheck("body", body, [
      ["spelling", "stoped", "stopped"],
      ["style", "returned back", "returned"],
    ]);
    cy.get(panel).should("contain", "拼写").and("contain", "stopped");
    cy.contains(panel + " p", "双写").should("be.visible");
    fit();
    cy.screenshot("journal-check-phone", { capture: "viewport" });
    checkButton("采纳").click();
    checkButton("忽略").click();
    checkButton("返回日记").click();
    const changed = body.replace("stoped", "stopped");
    paragraphs(changed);
    cy.get('[aria-label="返回工具"]').click();
    cy.location("pathname").should("eq", "/mobile/tools");
    cy.viewport(1440, 900);
    cy.visit(journal);
    editorReady();
    paragraphs(changed);
    cy.request(todayUrl()).its("body.data").should("include", { title: "Private title", body: changed });
    checkCount(1);
  });

  it("distinguishes failed and empty checks and requires new consent on tablet", () => {
    observeChecks();
    cy.viewport(820, 1180);
    cy.visit(journal);
    editorReady();
    const fail = "Provider unavailable.";
    cy.get(entry).type(fail, { delay: 0 });
    written();
    selectJournalWord("p", "unavailable");
    openCheck();
    preview(fail);
    cy.get(panel).should("contain", "全部正文");
    checkButton("发送本句并检查").click();
    cy.wait("@proofread").then(({ request, response }) => {
      expect(request.body).to.deep.equal({ scope: "sentence", text: fail });
      expect(response?.statusCode).to.equal(503);
      expect(JSON.stringify(response?.body)).not.to.contain(fail);
    });
    checkButton("重新预览").click();
    preview(fail);
    checkButton("取消").click();
    paragraphs(fail);
    checkCount(1);
    const pair = fail + "\n" + clean;
    cy.get(entry + " p").last().click().type("{moveToEnd}{enter}" + clean, { delay: 0 });
    paragraphs(pair);
    written();
    selectJournalWord("p:first-child", "unavailable");
    openCheck();
    checkButton("整篇正文").click();
    preview(pair, "body");
    checkButton("发送正文并检查").click();
    cy.wait("@proofread").then(({ request, response }) => {
      expect(request.body).to.deep.equal({ scope: "body", text: pair });
      expect(response?.statusCode).to.equal(503);
      expect(JSON.stringify(response?.body)).not.to.contain(fail).and.not.to.contain(clean);
    });
    checkButton("重新预览").click();
    preview(fail);
    checkButton("取消").click();
    checkCount(2);
    selectJournalWord("p:last-child", "issues");
    openCheck();
    sendCheck("sentence", clean, []);
    cy.get(panel).should("contain", "没有发现明显问题");
    checkButton("采纳").should("not.exist");
    fit();
    checkButton("返回日记").click();
    cy.request(todayUrl()).its("body.data.body").should("equal", pair);
    checkCount(3);
  });

  it("labels partial checks and discards a real response cancelled before delivery", () => {
    enableLocalWritingProvider();
    cy.intercept("POST", suggest).as("wordHint");
    // Hold the second real API response until cancellation. No timer race and no fabricated result.
    let release: (() => void) | undefined;
    cy.intercept("POST", proofread, (req) => {
      if (req.body.text === bridge) {
        req.continue(() => new Cypress.Promise<void>((resolve) => { release = resolve; }));
      }
    }).as("proofread");
    const partial = "We stoped here.";
    const body = partial + "\n" + bridge;
    cy.request("PUT", todayUrl(), { title: "", body, version: 0 });
    cy.visit(journal);
    editorReady();
    selectJournalWord("p:first-child", "stoped");
    openCheck();
    sendCheck("sentence", partial, [["spelling", "stoped", "stopped"]], true);
    cy.get(panel).should("contain", "部分").and("contain", "stopped");
    checkButton("忽略").click();
    checkButton("返回日记").click();
    selectJournalWord("p:last-child", "stoped");
    openCheck();
    preview(bridge);
    checkButton("发送本句并检查").click();
    cy.wrap(null).should(() => expect(release).to.be.a("function"));
    checkButton("取消检查").click();
    cy.get(panel).should("not.exist");
    cy.then(() => release!());
    tool("前一天");
    paragraphs("");
    cy.get(panel).should("not.exist");
    cy.contains("button", "回到今天").click();
    paragraphs(body);
    cy.get(panel).should("not.exist");
    cy.request(todayUrl()).its("body.data.body").should("equal", body);
    checkCount(2);
  });

  it("rejects unconfirmed scope, metadata, oversized input and wrong owners before proofreading", () => {
    enableLocalWritingProvider();
    cy.intercept("GET", todayUrl()).as("loadDay");
    cy.visit(journal);
    editorReady();
    cy.wait("@loadDay").then(({ request }) => {
      const owner = String(request.headers["x-requested-with"]);
      expect(owner).to.match(/^journal\/\d+$/);
      const base = { scope: "body", text: bridge };
      const deny = (body: object, status = 400, account = owner) => {
        cy.request({
          url: proofread,
          method: "POST",
          headers: { "X-Requested-With": account },
          body,
          failOnStatusCode: false,
        }).then((res) => {
          expect(res.status).to.equal(status);
          expect(JSON.stringify(res.body)).not.to.contain(bridge).and.not.to.contain("PRIVATE");
        });
      };
      deny({ text: bridge });
      deny({ ...base, scope: "auto" });
      deny({ ...base, title: "PRIVATE" });
      deny({ ...base, date: "2024-01-01" });
      deny({ ...base, assets: [{ caption: "PRIVATE" }] });
      deny({ ...base, text: " \n " });
      deny({ scope: "sentence", text: bridge + " " + home });
      deny({ scope: "sentence", text: "a".repeat(401) });
      deny({ ...base, text: "a".repeat(20001) });
      deny(base, 401, "journal/0");
      deny(base, 401, "XMLHttpRequest");
    });
    aiCalls(0);
    cy.request(journalApi).its("body.data.entries").should("be.empty");
  });

  it("blocks oversized previews without trimming or splitting the journal into requests", () => {
    observeChecks();
    const text = "a".repeat(401) + "\n" + "b".repeat(19598);
    cy.request({ method: "PUT", url: todayUrl(), body: { title: "", body: text, version: 0 }, log: false });
    cy.visit(journal);
    editorReady();
    selectJournalWord("p:first-child", "aaa");
    openCheck();
    cy.get(panel).should("contain", "超过 400");
    checkButton("发送本句并检查").should("be.disabled");
    checkButton("整篇正文").click();
    cy.get(panel + " blockquote").should((el) => {
      expect(el.text().length).to.equal(20000);
      expect(el.text() === text).to.equal(true);
    });
    checkButton("取消").click();
    cy.get(entry + " p").first().click().type("x");
    cy.get(entry + " p").first().should((el) => expect(el.text().length).to.equal(402));
    openCheck();
    checkButton("整篇正文").click();
    cy.get(panel).should("contain", "超过 20,000");
    checkButton("发送正文并检查").should("be.disabled");
    cy.get(panel + " blockquote").should("not.exist");
    checkButton("取消").click();
    tool("撤销");
    checkCount(0);
  });
});
