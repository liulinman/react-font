import type { NotificationItem } from "../../src/server/notification/notification.type";

describe("Notification inbox (local API fixtures)", () => {
  const drawer = ".english-world-notification-drawer";
  const entry = ".english-world-notification-item-button";
  const scroll = drawer + " .inbox-scroll";
  const bell = ".english-world-notification-button";
  const firstTitle = "近期事件口语微练习";
  const longBody = [
    "用一分钟描述最近经历的一件小事。试着用 recently、take place、in the end 等表达，注意过去时与连接词。",
    "Practise a recent-event answer. Describe what happened, when it happened and who was involved. Explain why you remember it.",
    "说完后听一遍自己的录音，检查时间、地点和感受是否都交代清楚。",
    "https://example.test/notes/" + "vocabulary".repeat(12),
    "最后再用一句话概括这次经历。",
  ].join("\n\n");

  function sample(index: number): NotificationItem {
    const published = new Date();
    published.setDate(published.getDate() - Math.floor(index / 2));
    published.setHours(index % 2 === 0 ? 12 : 8, 15, 0, 0);
    const content = [
      { title: firstTitle, category: "recent_event", body: longBody },
      { title: "今日雅思表达", category: "ielts_daily", body: "at an early stage 表示在早期阶段。试着在一段介绍行星形成过程的文章中辨认同义表达。" },
      { title: "近考高频词汇", category: "exam_vocabulary", body: "读一读 hillslope、upslope 和 downslope 在不同句子中的用法。" },
      { title: "听力地图题有新变化", category: "announcement", body: "现在可以一边看地图，一边切换题号。点「大图看题」可以放大查看路线。" },
    ] as const;
    return {
      id: 500 - index,
      sourceType: "manual",
      priority: "normal",
      publishedAt: published.toISOString(),
      readAt: [0, 1, 20, 46].includes(index) ? null : published.toISOString(),
      ...(content[index] ?? {
        title: "雅思听力复习 · 第 " + (index + 1) + " 期",
        body: "请重听一遍对话，注意说话者在纠正原来的答案时使用了哪些表达。",
        category: "ielts_daily",
      }),
    };
  }

  function openInbox(options: {
    empty?: boolean;
    gap?: boolean;
    failOnce?: "page" | "one" | "all";
    holdFirst?: Promise<void>;
  } = {}) {
    const rows = Array.from({ length: options.empty ? 0 : 47 }, (_, index) => sample(index));
    const count = () => rows.filter(item => !item.readAt).length;
    let failure = options.failOnce;
    const receipts: number[] = [];
    cy.intercept({ pathname: "/api/**" }, req => {
      const url = new URL(req.url);
      const path = url.pathname;
      let data: unknown = {};
      if (path.endsWith("/user/getCurrentUser")) data = { id: 901, username: "Learner" };
      else if (path.endsWith("/notifications")) {
        expect(url.searchParams.get("limit")).to.equal("20");
        // Inbox row IDs differ from notification IDs. Withdrawn notices can leave an empty page.
        const cursor = url.searchParams.get("cursor");
        if (!cursor) data = { list: rows.slice(0, 20), nextCursor: options.empty ? null : "981" };
        else if (cursor === "981" && failure === "page") {
          failure = undefined;
          req.reply({ statusCode: 503, body: { code: 503, message: "请求失败" } });
          return;
        } else if (cursor === "981" && options.gap) {
          req.alias = "withdrawnPage";
          data = { list: [], nextCursor: "961" };
        } else if (cursor === (options.gap ? "961" : "981")) {
          data = { list: rows.slice(20, 40), nextCursor: "941" };
        } else {
          expect(cursor).to.equal("941");
          data = { list: rows.slice(40), nextCursor: null };
        }
      } else if (path.endsWith("/notifications/unread-count")) data = { count: count() };
      else if (path.endsWith("/notifications/read-all")) {
        expect(req.method).to.equal("POST");
        req.alias = "readAll";
        if (failure === "all") {
          failure = undefined;
          req.reply({ statusCode: 503, body: { code: 503, message: "标记全部已读失败" } });
          return;
        }
        rows.forEach(item => item.readAt ??= new Date().toISOString());
        data = { unreadCount: count() };
      } else if (path.endsWith("/read")) {
        expect(req.method).to.equal("POST");
        req.alias = "readOne";
        const id = Number(path.split("/").at(-2));
        const item = rows.find(row => row.id === id);
        if (!item) throw new Error("Unexpected read receipt for notice " + id);
        receipts.push(id);
        if (failure === "one") {
          failure = undefined;
          req.reply({ statusCode: 503, body: { code: 503, message: "标记已读失败" } });
          return;
        }
        item.readAt = new Date().toISOString();
        data = { unreadCount: count() };
        if (options.holdFirst && receipts.length === 1) {
          return options.holdFirst.then(() => req.reply({ code: 200, data }));
        }
      } else if (path.endsWith("/knowledge-notes")) data = { list: [], total: 0, page: 1, pageSize: 20 };
      else if (path.endsWith("/knowledge-notes/folders")) data = { list: [], total: 0, unfiled: 0 };
      req.reply({ code: 200, data });
    });
    cy.visit("/englishWorld/knowledge-notes");
    cy.get(bell).should("be.visible").click();
    cy.get(drawer + " .ant-drawer-body").should("be.visible");
    return receipts;
  }

  function checkWidth(width: number) {
    cy.get(drawer).should($drawer => {
      expect($drawer[0].getBoundingClientRect().width).to.be.at.most(width);
      expect($drawer[0].scrollWidth).to.be.at.most($drawer[0].clientWidth + 1);
    });
    cy.get(scroll).should($list => {
      expect($list[0].scrollWidth).to.be.at.most($list[0].clientWidth + 1);
    });
  }

  for (const [width, height] of [[1366, 900], [820, 1180], [390, 844]]) {
    it("keeps summaries compact and the full body readable at " + width + "px", () => {
      cy.viewport(width, height);
      openInbox();
      cy.get(entry).should("have.length", 20);
      for (const label of ["今天", "昨天", "更早"]) cy.contains(drawer, label).should("exist");
      cy.get(drawer).should("not.contain", "展开").and("not.contain", "收起");
      cy.get(".english-world-notification-item-body").first().should($body => {
        const node = $body[0];
        expect(node.scrollHeight).to.be.greaterThan(node.clientHeight);
        expect(node.clientHeight).to.be.at.most(2 * parseFloat(getComputedStyle(node).lineHeight) + 1);
      });
      checkWidth(width);
      cy.get(drawer).screenshot("inbox-" + width);
      cy.contains(entry, firstTitle).click();
      cy.wait("@readOne").its("request.url").should("include", "/notifications/500/read");
      cy.get(".inbox-detail-body").should("be.visible").and("have.text", longBody).should($body => {
        const node = $body[0];
        expect(node.scrollWidth).to.be.at.most(node.clientWidth + 1);
        expect(node.scrollHeight).to.be.at.most(node.clientHeight + 1);
      });
      checkWidth(width);
      cy.get(drawer).screenshot("detail-" + width);
      cy.contains("button", "返回列表").click();
      cy.contains(entry, firstTitle).should("be.visible");
      cy.get(bell).should("have.attr", "aria-label").and("contain", "3");
    });
  }

  it("loads all 47 rows and restores a scrolled position on return from a late message", () => {
    openInbox();
    cy.get(entry).should("have.length", 20);
    cy.contains("button", "加载更多").click();
    cy.get(entry).should("have.length", 40);
    cy.contains("button", "加载更多").click();
    cy.get(entry).should("have.length", 47);
    cy.contains("button", "加载更多").should("not.exist");
    cy.contains(entry, "第 47 期").scrollIntoView();
    cy.get(scroll).invoke("scrollTop").then(before => {
      expect(before).to.be.greaterThan(0);
      cy.contains(entry, "第 47 期").click({ scrollBehavior: false });
      cy.wait("@readOne").its("request.url").should("include", "/notifications/454/read");
      cy.contains("button", "返回列表").click();
      cy.get(scroll).should($el => expect($el[0].scrollTop).to.be.closeTo(before!, 2));
    });
    cy.get(entry).should("have.length", 47);
    cy.contains(entry, "第 47 期").should("be.visible");
  });

  it("finds unread messages beyond a withdrawn page and marks all read only on request", () => {
    openInbox({ gap: true });
    cy.contains("button", /未读.*4/).click();
    cy.wait("@withdrawnPage");
    cy.contains(entry, "第 47 期").should("exist");
    cy.get(entry).should("have.length", 4);
    cy.get(drawer).screenshot("inbox-unread");
    cy.contains(entry, "第 21 期").click();
    cy.wait("@readOne").its("request.url").should("include", "/notifications/480/read");
    cy.contains("button", "返回列表").click();
    cy.get(entry).should("have.length", 3);
    cy.contains(entry, "第 21 期").should("not.exist");
    cy.contains("button", "全部已读").click();
    cy.wait("@readAll");
    cy.contains("没有未读消息").should("be.visible");
    cy.get(entry).should("not.exist");
    cy.contains("button", "全部消息").click();
    cy.get(entry).should("have.length", 47);
  });

  it("keeps a failed receipt unread and lets the reader retry from the open message", () => {
    const receipts = openInbox({ failOnce: "one" });
    cy.contains(entry, firstTitle).click();
    cy.wait("@readOne").its("response.statusCode").should("eq", 503);
    cy.get(".inbox-detail-body").should("have.text", longBody);
    cy.get(bell).should("have.attr", "aria-label").and("contain", "4");
    cy.contains("button", "重试标为已读").click();
    cy.wait("@readOne").its("response.statusCode").should("eq", 200);
    cy.contains("button", "重试标为已读").should("not.exist");
    cy.contains("button", "返回列表").click();
    cy.contains(entry, firstTitle).find(".inbox-dot").should("not.exist");
    cy.contains(entry, "今日雅思表达").find(".inbox-dot").should("exist");
    cy.get(bell).should("have.attr", "aria-label").and("contain", "3");
    cy.then(() => expect(receipts).to.deep.equal([500, 500]));
  });

  it("preserves all unread rows on a failed read-all and offers the correct retry", () => {
    openInbox({ failOnce: "all" });
    cy.contains("button", /未读.*4/).click();
    cy.get(entry).should("have.length", 4);
    cy.contains("button", "全部已读").click();
    cy.wait("@readAll").its("response.statusCode").should("eq", 503);
    cy.get(entry).should("have.length", 4);
    cy.get(bell).should("have.attr", "aria-label").and("contain", "4");
    cy.contains("button", "重新加载").should("not.exist");
    cy.contains("button", "重试全部已读").click();
    cy.wait("@readAll").its("response.statusCode").should("eq", 200);
    cy.contains("没有未读消息").should("be.visible");
    cy.contains("button", "全部已读").should("not.exist");
    cy.get(bell).should("have.attr", "aria-label", "通知");
  });

  it("keeps both reads when the second message opens before the first receipt arrives", () => {
    let release!: () => void;
    const holdFirst = new Promise<void>(resolve => { release = resolve; });
    const receipts = openInbox({ holdFirst });
    cy.contains(entry, firstTitle).click();
    cy.wrap(receipts).should("deep.equal", [500]);
    cy.contains("button", "返回列表").click();
    cy.contains("button", "全部已读").should("be.disabled");
    cy.contains(entry, firstTitle).click();
    cy.contains("button", "返回列表").click();
    cy.contains(entry, "今日雅思表达").click();
    cy.get(".inbox-detail-body").should("contain", "at an early stage");
    cy.then(() => release());
    cy.wait("@readOne").its("request.url").should("include", "/notifications/500/read");
    cy.wait("@readOne").its("request.url").should("include", "/notifications/499/read");
    cy.contains("button", "返回列表").click();
    cy.contains("button", "全部已读").should("be.enabled");
    cy.get(bell).should("have.attr", "aria-label").and("contain", "2");
    cy.then(() => expect(receipts).to.deep.equal([500, 499]));
    cy.contains("button", /未读.*2/).click();
    cy.contains(entry, "第 47 期").should("exist");
    cy.get(entry).should("have.length", 2);
    cy.contains(entry, firstTitle).should("not.exist");
    cy.contains(entry, "今日雅思表达").should("not.exist");
  });

  it("retains the first page on load failure and retries the same cursor", () => {
    openInbox({ failOnce: "page" });
    cy.get(entry).should("have.length", 20);
    cy.contains("button", "加载更多").click();
    cy.contains("button", /重试|重新加载/).should("be.visible");
    cy.get(entry).should("have.length", 20);
    cy.contains("button", /重试|重新加载/).click();
    cy.get(entry).should("have.length", 40);
    cy.contains(entry, "第 21 期").should("exist");
  });

  it("distinguishes a completely empty inbox from no unread messages", () => {
    openInbox({ empty: true });
    cy.contains("暂无消息").should("be.visible");
    cy.get(entry).should("not.exist");
    cy.contains("button", "加载更多").should("not.exist");
  });
});
