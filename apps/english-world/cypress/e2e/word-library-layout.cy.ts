describe("word library dictionary layout", () => {
  for (const [width, pageSize] of [[1440, 10], [1920, 10], [1440, 50]]) {
    it(`keeps entries readable and actions contained at ${width}px / ${pageSize} rows`, () => {
      cy.viewport(width, 1000);
      cy.intercept("POST", "/api/user/getCurrentUser", { code: 200, data: { id: 1, username: "tester" } });
      cy.intercept("POST", "/api/config/getAll", { code: 200, data: {} });
      cy.intercept("GET", "/api/notifications*", { code: 200, data: { list: [], count: 0 } });
      cy.intercept("GET", "/api/notifications/unread-count", { code: 200, data: { count: 0 } });
      cy.intercept("GET", "/api/browser-reading/words/*/sources", { code: 200, data: [] });
      cy.intercept("POST", "/api/english/filterWordList", {
        code: 200,
        data: {
          list: Array.from({ length: pageSize }, (_, index) => ({
            id: index + 1, englishWord: `attendance${index}`, englishChinese: "出席；参加；出勤",
            englishPhonetic: "/əˈtendəns/", englishPartSpeech: [0], englishType: 0,
            englishLevel: 0, englishNote: "A note about attendance.",
          })), total: pageSize, totalPages: 1,
        },
      }).as("words");
      cy.visit("/englishWorld/words");
      cy.wait("@words");
      if (pageSize === 50) {
        cy.get(".ant-pagination-options-size-changer").click();
        cy.get(".ant-select-item-option").contains(/50\s*条\/页/).click();
        cy.wait("@words");
      }
      cy.document().should((doc) => {
        expect(doc.documentElement.scrollWidth, "page should not overflow horizontally").to.be.at.most(doc.documentElement.clientWidth);
      });
      cy.get(".english-world-main").should(($main) => {
        expect($main[0].scrollWidth, "main should not overflow horizontally").to.be.at.most($main[0].clientWidth);
      });
      cy.get('.word-dictionary').should('be.visible');
      cy.get('.word-dictionary table').should('not.exist');
      cy.get('.word-dictionary-index input[type=checkbox]').should('have.length',pageSize+1);
      cy.get('.word-dictionary-head button').each($button=>{const parent=$button[0].closest('.word-dictionary-detail')!.getBoundingClientRect();const rect=$button[0].getBoundingClientRect();expect(rect.right).lte(parent.right);});
      cy.contains("A note about attendance.").should("be.visible");
      cy.get(".word-dictionary-row").first().then(($first) => {
        // Measure within the page, independent of the route's entry animation.
        const offset = (row: HTMLElement) =>
          row.getBoundingClientRect().top - row.closest(".word-dictionary-page")!.getBoundingClientRect().top;
        const top = offset($first[0]);
        expect($first[0].getBoundingClientRect().top).to.be.lessThan(285);
        cy.get('input[aria-label="选择 attendance0"]').check({ scrollBehavior: false });
        cy.get(".word-dictionary-row").first().should(($row) => {
          expect(offset($row[0])).to.be.closeTo(top, 0.5);
        });
        cy.get('button[aria-label="开始记忆"]').should("be.enabled");
        cy.get('button[aria-label="查看 attendance1"]').click();
        cy.get('input[aria-label="选择 attendance0"]').should("be.checked");
        cy.get('input[aria-label="选择 attendance1"]').should("not.be.checked");
        cy.contains("button", "批量操作").click();
        cy.contains('[role="menuitem"]', "清空选择").click();
        cy.get('button[aria-label="开始记忆"]').should("be.disabled");
      });
      cy.screenshot(`word-library-${width}-${pageSize}`, { capture: "viewport" });
    });
  }
});
