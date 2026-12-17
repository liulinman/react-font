import { loginTestAccount } from './login-test-account';

const base = '/api/browser-reading';
const redirect = 'https://ibpanaiimdbfnndkcfepjfdaopgfcdnn.chromiumapp.org/english-world';
const verifier = 'a'.repeat(43);
const challenge = 'ZtNPunH49FD35FWYhT5Tv8I7vRKQJ8uxMaL0_9eHjNA';
const source = 'https://reader.example/ashford?edition=4#riverside';
const personal = '/englishWorld/reading-practices?mode=practice&source=personal';
const passage = [
  'At Ashford’s riverside interchange, every timetable was translated into six languages.',
  'Enquiries at the information desk fell sharply, prompting officials to declare the scheme a success.',
  'However, the desk began closing at noon that same week, having previously stayed open until six.',
  'Meanwhile, at the nearby science park, 420 employees activated subsidised bus passes.',
  'Weekday entries to the staff car park fell by 300 on average over the following month.',
];
const stem = 'Most of those who received the discount had previously been motorists.';

function checkNoSolution(data: object) {
  for (const key of ['key', 'refs', 'why', 'attempts', 'choice', 'solution']) {
    expect(data).not.to.have.property(key);
  }
}

function checkArticleLink() {
  cy.contains('a', '阅读原文').should('have.attr', 'href', source);
  cy.contains('a', '阅读原文').should('have.attr', 'target', '_blank');
  cy.contains('a', '阅读原文').should('have.attr', 'rel', 'noopener noreferrer');
  cy.contains('a', '阅读原文').should('have.attr', 'referrerpolicy', 'no-referrer');
}

describe('Browser reading paragraph practice', () => {
  let token: string;

  function post(action: string, data: object) {
    return cy.request({
      method: 'POST', url: `${base}/practice/${action}`, log: false,
      body: data, headers: { Authorization: `Bearer ${token}` },
    });
  }

  beforeEach(() => {
    cy.task('resetDatabase', null, { timeout: 60000 }).then(fixture => {
      const { account } = fixture as { account: { username: string; password: string } };
      cy.request({
        method: 'POST', url: '/api/admin/login', log: false,
        body: { username: 'automation_admin', password: 'AutomationAdmin123!' },
      });
      cy.request({
        method: 'PUT', url: '/api/admin/ai-services/deepseek', log: false,
        body: { enabled: true, apiKey: 'fixture-only-ai-key' },
      }).its('body.data.enabled').should('eq', true);
      return loginTestAccount(account);
    });
    cy.request({
      method: 'POST', url: `${base}/authorize`, log: false,
      body: { redirect, challenge, state: 'f'.repeat(43), scope: 'paragraph-practice' },
    }).then(({ body }) => {
      const code = new URL(body.data.redirect).searchParams.get('code');
      return cy.request({ method: 'POST', url: `${base}/exchange`, body: { code, verifier }, log: false });
    }).then(({ body }) => {
      expect(body.data.scope).to.equal('paragraph-practice');
      token = body.data.accessToken;
    });
  });

  function saveSecondQuestion() {
    return post('generate', { text: passage.join(' '), requestId: crypto.randomUUID() }).then(({ body }) => {
      const { sessionId, questions, sentences } = body.data;
      expect(sentences).to.deep.equal(passage);
      expect(questions).to.have.length(2);
      questions.forEach(checkNoSolution);
      expect(questions[0].type).to.equal('single');
      expect(questions[0].options).to.have.length(4);
      expect(questions[1].stem).to.equal(stem);
      expect(questions[1].options).to.deep.equal(['TRUE', 'FALSE', 'NOT GIVEN']);
      const questionId = questions[1].id;
      return post('grade', { sessionId, answers: [2, 1] }).then(({ body: grade }) => {
        const { results } = grade.data;
        expect(results).to.have.length(2);
        expect(results[0]).to.include({ id: questions[0].id, key: 2, choice: 2, saved: false });
        expect(results[1]).to.include({ id: questionId, key: 2, choice: 1, saved: false });
        expect(results[1].refs).to.deep.equal([3, 4]);
        return post('save', { sessionId, questionId, saved: true, url: source });
      }).then(({ body: saved }) => {
        expect(saved.data.saved).to.equal(true);
        return cy.wrap({ sessionId, questionId }, { log: false });
      });
    });
  }

  it('grades both questions and saves only the chosen favorite with its source', () => {
    saveSecondQuestion().then(({ sessionId, questionId }) => {
      post('save', { sessionId, questionId, saved: true, url: source });
      post('status', { sessionId }).its('body.data.savedIds').should('deep.eq', [questionId]);
      cy.request(`${base}/favorites`).then(({ body }) => {
        expect(body.data.items).to.have.length(1);
        const item = body.data.items[0];
        checkNoSolution(item);
        expect(item).to.include({ id: questionId, type: 'tfng', stem, url: source, attemptCount: 1 });
        expect(item.sentences).to.deep.equal(passage);
      });
      cy.request(`${base}/favorites/${questionId}`).then(({ body }) => checkNoSolution(body.data));
    });
    cy.visit(personal);
    cy.contains('a', '好题收藏').click();
    cy.location('search').should('eq', '?mode=practice&source=personal&view=favorites');
    cy.get('[aria-label="收藏题目"] li').should('have.length', 1).and('contain.text', stem);
    checkArticleLink();
    cy.contains('button', '看解析').click();
    cy.contains('作答记录 · 1 次');
    cy.contains('首次作答').should('contain.text', 'FALSE');
    cy.contains('原文没有把车次和领优惠的人对应起来');
    checkArticleLink();
    cy.reload();
    cy.contains('已作答 1 次');
  });

  it('retries without hints and preserves history through mastery and undo', () => {
    cy.viewport(1440, 900);
    saveSecondQuestion();
    cy.visit(personal + '&view=favorites');
    cy.contains('button', '重做原题').click();
    cy.get('.reading-favorites').within(() => {
      cy.contains(stem);
      cy.contains(passage[0]);
      cy.get('input[type=radio]').should('have.length', 3);
      cy.get('input:checked, mark, details').should('not.exist');
      cy.contains('原文没有把车次和领优惠的人对应起来').should('not.exist');
      cy.contains('首次作答').should('not.exist');
      cy.contains('button', '提交答案').should('be.disabled');
      cy.contains('label', 'NOT GIVEN').click();
      checkArticleLink();
      cy.get('input:checked').should('have.value', '2');
      cy.contains('button', '提交答案').click();
      cy.contains('答对了');
      cy.get('mark').should('have.length', 2).first().should('contain.text', passage[3]);
      cy.contains('作答记录 · 2 次');
      cy.contains('首次作答').should('contain.text', 'FALSE');
      cy.contains('第 1 次重做').should('contain.text', 'NOT GIVEN');
      cy.contains('button', '标记掌握').click();
      cy.contains('button', '恢复待复习').should('be.enabled');
      cy.contains('button', '好题收藏').click();
      cy.contains('button', '已掌握').click();
      cy.contains(stem);
      cy.get('button[aria-label^="取消收藏"]').click();
      cy.contains('已取消收藏');
      cy.contains(stem).should('not.exist');
      cy.contains('button', '撤销').click();
      cy.contains(stem);
    });
    cy.reload();
    cy.contains('已作答 2 次');
    cy.contains('button', '看解析').click();
    cy.contains('作答记录 · 2 次');
    cy.contains('button', '恢复待复习').click();
    cy.contains('button', '标记掌握').should('be.enabled');
  });
});
