describe("Import original reading materials", () => {
  it("keeps generation fields out of formatting and submits only relevant settings", () => {
    cy.viewport(1280, 720);
    cy.intercept("GET", "**/api/admin/me", {
      code: 200,
      data: { username: "tester" },
    });
    cy.intercept("GET", "**/api/admin/users*", {
      code: 200,
      data: { list: [], total: 0 },
    });
    cy.intercept("GET", "**/api/admin/reading-practices*", {
      code: 200,
      data: { list: [], total: 0 },
    });
    cy.intercept("GET", "**/api/admin/notification*", {
      code: 200,
      data: { list: [], total: 0 },
    });
    cy.intercept("POST", "**/api/admin/reading-practices/imports", (req) => {
      expect(req.body.mode).to.equal("format");
      expect(req.body.autoProcess).to.equal(false);
      expect(req.body.text).to.equal("Original passage and its original questions.");
      expect(req.body.config).to.deep.equal({ targetType: "all" });
      req.reply({ code: 200, data: { id: 7, status: "queued" } });
    }).as("import");
    cy.visit("/admin/");
    cy.contains("nav button", "阅读练习").click();
    cy.contains("button", "新建练习").click();
    cy.intercept("GET", "**/api/admin/reading-practices/7", {
      code: 200, data: { id: 7, title:"Original passage", status: "queued", config: {targetType:"all"}, workflow:{revision:1,sources:[]} },
    }).as("loadDraft");
    cy.intercept("GET", "**/api/admin/reading-practices/7/feedback",{code:200,data:{list:[]}});
    cy.get(".reading-create .ant-drawer-body").within(() => {
      cy.contains(".ant-segmented-item", "粘贴文本").click();
      cy.get(".reading-create-more summary").click();
      cy.get("#config_topic").should("not.exist");
      cy.get("#config_wordCount").should("not.exist");
      cy.get("#config_questionCount").should("not.exist");
      cy.contains("label", "根据文章重新出题").click();
      cy.get("#config_questionCount").scrollIntoView().should("be.visible");
      cy.get("#config_wordCount").should("not.exist");
      cy.contains("label", "仅转录，不补答案").click();
      cy.get("#config_questionCount").should("not.exist");
      cy.get("#text").type("Original passage and its original questions.");
    });
    cy.document().should(doc => expect(doc.documentElement.scrollWidth).to.be.at.most(doc.documentElement.clientWidth));
    cy.screenshot("import-materials-simple-form", { capture: "viewport" });
    cy.get('.reading-create-more summary').click();
    cy.screenshot("import-materials-submit", { capture: "viewport" });
    cy.contains("button", "开始整理").click();
    cy.wait("@import");
    cy.wait("@loadDraft");
    cy.get(".reading-create .ant-drawer-body").should("not.exist");
    cy.get(".reading-workbench").should("be.visible");
  });
});
