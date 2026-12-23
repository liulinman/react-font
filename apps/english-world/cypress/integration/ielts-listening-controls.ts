export const answer = (id: number) => cy.get(`#ielts-answer-${id}`);

export function assertZoomPreservesMarkers(whileZoomed?: () => void) {
  const nodes = () => cy.get('.ielts-map-scroll svg [data-map-node]');
  const positions = (items: JQuery<HTMLElement>) =>
    Array.from(items, (node) => [node.getAttribute('data-map-node'), node.getAttribute('transform')]);
  nodes().then((items) => {
    const initial = positions(items);
    expect(initial).not.to.be.empty;
    initial.forEach(([, transform]) => expect(transform).to.match(/^translate\(/));
    cy.get('button[aria-label="放大地图"]').click();
    cy.viewport(1280, 800);
    cy.get('button[aria-label="复位"]').should('have.text', '125%');
    nodes().should((current) => expect(positions(current)).to.deep.eq(initial));
    whileZoomed?.();
    cy.get('button[aria-label="复位"]').click();
    cy.viewport(1440, 900);
    cy.get('button[aria-label="复位"]').should('have.text', '100%');
    nodes().should((current) => expect(positions(current)).to.deep.eq(initial));
  });
}

// Exercise the same campus paper in the full suite and the visibility regression.
export function exerciseCampusQuestions() {
  answer(1).type('library');
  answer(2).type('cafe');
  cy.get('svg[aria-label="Campus text map 地图"]').should('be.visible');
  assertZoomPreservesMarkers(() => {
    answer(1)
      .should('have.value', 'library')
      .clear()
      .type('sports hall')
      .should('have.value', 'sports hall')
      .clear()
      .type('library');
  });

  const radio = (id: number, letter: string) =>
    cy.get(`#ielts-question-${id} input[type="radio"][value="${letter}"]`);
  radio(3, 'A').click().should('be.checked');
  radio(3, 'B').click().should('be.checked');
  radio(3, 'A').should('not.be.checked');
  radio(3, 'B').click().should('not.be.checked');
  radio(3, 'A').focus();
  cy.press(Cypress.Keyboard.Keys.SPACE);
  radio(3, 'A').should('be.checked');

  const box = (letter: string) => cy.get(`#ielts-question-4 input[type="checkbox"][value="${letter}"]`);
  cy.get('.ielts-format-multiple .ielts-stem')
    .should('have.length', 1)
    .and('contain', 'Which TWO things should visitors bring?');
  cy.get('#ielts-question-4 input[type="checkbox"]').should('have.length', 3);
  box('A').check();
  cy.get('.ielts-number[aria-label="第4–5题 部分已答"]').should('be.visible');
  box('C').check();
  cy.get('.ielts-choice-count').should('contain', '2/2').and('contain', 'Deselect one');
  box('B').should('be.disabled');
  box('C').uncheck();
  box('B').should('be.enabled').focus();
  cy.press(Cypress.Keyboard.Keys.SPACE);
  box('A').should('be.checked');
  box('B').should('be.checked');
  box('C').should('not.be.checked').and('be.disabled');
  cy.get('.ielts-number[aria-label="第4–5题 已答"]').click();
  answer(4).should('be.focused').and('be.checked');

  answer(6).select('A');
  answer(7).select('A');
  cy.contains('本组各选项不可重复使用，请检查重复答案。').should('be.visible');
  answer(7).focus();
  cy.press('b');
  cy.press(Cypress.Keyboard.Keys.TAB);
  answer(7).should('have.value', 'B');
  cy.get('.ielts-duplicate').should('not.exist');
  cy.get('.ielts-group[aria-label="Shared courses"]').should('contain', 'more than once');
  radio(8, 'A').check();
  radio(9, 'A').focus();
  cy.press(Cypress.Keyboard.Keys.SPACE);
  radio(8, 'A').should('be.checked');
  radio(9, 'A').should('be.checked');
  answer(10).type('observatory');
}

// Only the current Part expands. A shared prompt such as 23–24 represents two
// scores even though there is one jump target.
export function checkFullPaperNavigation(expected?: Record<string, string>) {
  cy.get('.ielts-part-tab').should('have.length', 4);
  for (let part = 1; part <= 4; part++) {
    cy.contains('.ielts-part-tab', `Part ${part}`).click();
    cy.get('.ielts-part-tab[aria-expanded="true"]').should('have.length', 1).and('have.text', `Part ${part}`);
    cy.get('.ielts-part-banner h2').should('have.text', `Part ${part}`);
    cy.get('.ielts-paper-scroll').should('have.length', 1).should((paper) => {
      expect(paper.attr('aria-label')).to.equal(`Part ${part} 题纸`);
      expect(paper[0].scrollWidth, 'paper fits the available width').to.be.at.most(paper[0].clientWidth + 1);
    });
    cy.get('.ielts-number').then((buttons) => {
      const stops = Array.from(buttons, (button) => {
        const [first, last = first] = button.textContent!.trim().split('–').map(Number);
        return Array.from({ length: last - first + 1 }, (_, i) => first + i);
      });
      expect(stops.flat()).to.deep.eq(Array.from({ length: 10 }, (_, i) => (part - 1) * 10 + i + 1));
      if (!expected) return;
      stops.forEach((ids, index) => {
        const first = ids[0];
        cy.get('.ielts-number').eq(index).click();
        answer(first).should('be.focused').should((field) => {
          const target = field[0];
          const rect = target.getBoundingClientRect();
          const center = target.ownerDocument.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          expect(center, 'answer is clear of sticky headers and navigation').to.equal(target);
        });
        answer(first).then((field) => {
          if (field.is('select')) answer(first).select(expected[first]);
          else if (field.is(':radio, :checkbox')) {
            for (const id of ids) {
              cy.get(`#ielts-question-${first} input`).check(expected[id]);
            }
          } else answer(first).clear().type(expected[first], { parseSpecialCharSequences: false });
        });
        cy.get('.ielts-number').eq(index).should('have.class', 'is-answered');
      });
    });
    if (expected) cy.get('.ielts-part-count').should('have.text', '已答 10 / 10');
  }
}
