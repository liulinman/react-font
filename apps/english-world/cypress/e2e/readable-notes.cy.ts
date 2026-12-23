// UI fixtures verify formatting/source preservation, not real account persistence.
const body = '## 用法说明\n\n**核心区别**\n普通第一行\n普通第二行\n\n- preserve food\n- preserve evidence\n\n> Keep the original meaning.\n\n| 词语 | 释义 | 例句 | 补充一 | 补充二 | 补充三 |\n| --- | --- | --- | --- | --- | --- |\n| preserve | 保留 | preserve knowledge | 原文 | 原文 | 原文 |\n\n```text\n**这是代码，不应加粗**\n```\n\n<script>window.noteExecuted=true</script>\n\n[课程](https://example.com)\n';
const note = { id: 7, title: '笔记排版示例', category: '词语辨析', body, examples: '**例句**\nKeep it safe.', source: '课程', words: [], folderId: null, version: 1, createdAt: '2026-10-20', updatedAt: '2026-10-20' };
const word = { id: 1, englishWord: 'preserve', englishChinese: '保留', englishLevel: 1, englishType: 0, englishNote: body };
describe('Readable notes', () => {
  beforeEach(() => {
    cy.intercept('POST', '**/user/getCurrentUser', { code: 200, data: { id: 1, username: 'tester', avatar: '' } });
    cy.intercept('GET', '**/api/notifications?*', { code: 200, data: { list: [], total: 0 } });
    cy.intercept('GET', '**/api/notifications/unread-count', { code: 200, data: { count: 0 } });
    cy.intercept('GET', '**/api/notifications/events', { statusCode: 200, headers: { 'content-type': 'text/event-stream' }, body: '' });
    cy.intercept('GET', '**/api/knowledge-notes/folders', { code: 200, data: { list: [], total: 0, unfiled: 1 } });
    cy.intercept('GET', '**/api/knowledge-notes?*', { code: 200, data: { list: [note], total: 1, page: 1, pageSize: 20 } });
    cy.intercept('GET', '**/api/knowledge-notes/7', { code: 200, data: note });
    cy.intercept('POST', '**/api/english/findWordList', { code: 200, data: { list: [word], total: 1, totalPages: 1 } });
    cy.intercept('POST', '**/api/english/filterWordList', { code: 200, data: { list: [word], total: 1, totalPages: 1 } });
    cy.intercept('GET', '**/api/browser-reading/words/1/sources', { code: 200, data: [] });
  });
  it('renders saved notes and keeps the exact source through preview and save', () => {
    cy.viewport(1280, 850);
    cy.visit('/englishWorld/knowledge-notes/7');
    cy.get('.knowledge-body h2').should('have.text', '用法说明');
    cy.get('.knowledge-body strong').should('contain', '核心区别');
    cy.get('.knowledge-body table').should('be.visible');
    cy.get('.knowledge-body script,.knowledge-body img').should('not.exist');
    cy.get('.knowledge-body pre').should('contain', '**这是代码，不应加粗**');
    cy.window().its('noteExecuted').should('not.exist');
    cy.screenshot('notes-reader-desktop', { capture: 'viewport' });
    cy.contains('a', /^编辑$/).click();
    cy.get('button[aria-label="预览正文"]').click();
    cy.get('[aria-label="正文预览"] h2').should('have.text', '用法说明');
    cy.get('button[aria-label="编辑正文"]').click();
    cy.get('#knowledge-body').should('have.value', body);
    cy.intercept('PUT', '**/api/knowledge-notes/7', req => { expect(req.body.body).to.eq(body); expect(req.body.examples).to.eq(note.examples); req.reply({ code: 200, data: { ...note, version: 2 } }); }).as('save');
    cy.contains('button', /^保存$/).click();
    cy.wait('@save');
    cy.get('.knowledge-body h2').should('have.text', '用法说明');
  });
  it('shows clean summaries and a locally scrolling table in mobile and dark mode', () => {
    cy.viewport(390, 844);
    cy.visit('/mobile/tools/knowledge-notes');
    cy.get('.knowledge-summary').should('contain', '用法说明').and('not.contain', '##').and('not.contain', '**核心区别**');
    cy.contains('a', '笔记排版示例').click();
    cy.get('.note-table-scroll').should('have.css', 'overflow-x', 'auto');
    cy.get('body').then($body => expect($body[0].scrollWidth).to.be.at.most(390));
    cy.document().then(doc => doc.documentElement.setAttribute('data-theme', 'dark'));
    cy.get('.knowledge-body strong').should('be.visible');
    cy.screenshot('notes-reader-mobile-dark', { capture: 'viewport' });
    cy.visit('/mobile/words/1');
    cy.get('[aria-label="释义与笔记"] .note-content h2').should('contain', '用法说明');
  });
  for (const { path, width, height } of [
    { path: '/englishWorld/word-books', width: 1280, height: 850 },
    { path: '/englishWorld/word-books/demo', width: 820, height: 1180 },
  ]) {
    it(`keeps word notes readable after redirecting ${path} to the library`, () => {
      cy.viewport(width, height);
      cy.intercept({ pathname: /^\/api\/word-books(?:\/|$)/ }, { statusCode: 410 }).as('retiredBooks');
      cy.visit(path);
      cy.location('pathname').should('eq', '/englishWorld/words');
      cy.get('.word-dictionary-title h2').should('have.text', word.englishWord);
      cy.get('.word-dictionary-note .note-content h2').should('have.text', '用法说明');
      cy.get('.word-dictionary-note strong').should('contain', '核心区别');
      cy.get('.word-dictionary-note script,.book-screen,.book-print-only').should('not.exist');
      cy.window().its('noteExecuted').should('not.exist');
      cy.get('@retiredBooks.all').should('have.length', 0);
    });
  }
});
