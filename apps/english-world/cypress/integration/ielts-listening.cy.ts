import { assertZoomPreservesMarkers, checkFullPaperNavigation } from './ielts-listening-controls';
import {loginTestAccount} from './login-test-account';
// Real application HTTP/MySQL. Local vendor double proves flow, not voice/content quality.
describe('IELTS listening closed loop',()=>{
 let f:{account:{username:string;password:string}};
 const post=(path:string,body:Cypress.RequestBody={})=>cy.request('POST',`/api${path}`,body);
 const openNewMaterial = () => {
  cy.visit('/englishWorld/ielts-listening');
  cy.contains('button[aria-expanded="false"]','新建材料').click();
  cy.get('#ielts-create').should('be.visible');
 };
 const fixtureLimit = (provider: 'deepseek' | 'doubao', values: Record<string, number>) => {
  cy.request('PUT', '/api/admin/ai-services/limits/' + provider, values)
   .its('body.data.providers.' + provider).should('include', values);
 };
 // resetFixtures clears scoped settings, usage, rate buckets and audio cache.
 // The automation-only endpoint belongs to the local in-process vendor double.
 beforeEach(() => {
  expect(new URL(Cypress.config('baseUrl')!).origin).to.eq('http://127.0.0.1:13318');
  cy.request({ url: '/api/__automation/ready', followRedirect: false })
   .its('body.suite').should('eq', 'english-world-local');
  cy.task('resetDatabase').then(v => { f = v as typeof f; });
  post('/admin/login',{username:'automation_admin',password:'AutomationAdmin123!'});
  ['deepseek','doubao'].forEach(p=>cy.request('PUT',`/api/admin/ai-services/${p}`,{enabled:true,apiKey:'fixture-only-ai-key'}));
  // A Part 1 dialogue requires twenty clips, beyond the default ten per minute.
  fixtureLimit('doubao', { requestsPerMinute: 20 });
  cy.then(() => loginTestAccount(f.account));
 });
 it('fills notes, restores saved answers, submits and retries without replacing first score',()=>{
  openNewMaterial();cy.contains('button', /^Part 1/).click();cy.get('.ielts-setup-fields select').eq(0).select('completion');cy.contains('button','生成原创材料').click();cy.contains('button','开始作答',{timeout:30000}).click();
  cy.contains('button','开始听力').should('be.enabled').click();cy.get('input[aria-label^="第"]').should('have.length',10);cy.get('.ielts-group').should('not.contain.text','Monday');
  cy.get('input[aria-label^="第"]').each(el=>cy.wrap(el).type('Monday'));cy.contains('已保存',{timeout:10000}).scrollIntoView().should('be.visible');cy.reload();cy.get('input[aria-label^="第"]').first().should('have.value','Monday');
  cy.contains('button','检查并交卷').click();cy.contains('还有 0 题未答').should('be.visible');cy.contains('button','确认交卷').click();cy.contains('h2','本次结果 10 / 10').should('be.visible');cy.contains('button',/^原文$/).click();cy.contains('听力原文').scrollIntoView().should('be.visible');cy.contains('button','同题再练').click();cy.contains('button','开始听力').should('be.visible');cy.request('/api/ielts-listening/attempts').its('body.data').should('have.length',2);
 });
 it('renders a usable map with keyboard-selectable letter answers and records results',()=>{
  fixtureLimit('doubao', { requestsPerMinute: 60 });
  openNewMaterial();cy.contains('button', /^Part 2/).click();cy.get('.ielts-setup-fields select').eq(0).select('map');cy.contains('button','生成原创材料').click();cy.contains('button','开始作答',{timeout:30000}).click();cy.contains('button','开始听力').should('be.enabled').click();cy.get('svg[aria-label="Riverside Park 地图"]').should('be.visible');cy.screenshot('ielts-map-question',{capture:'viewport'});
  assertZoomPreservesMarkers();
  cy.get('select[aria-label^="第"]').first().select('A').select('').should('have.value','');cy.get('select[aria-label^="第"]').each(el=>cy.wrap(el).select('A'));cy.contains('button','检查并交卷').click();cy.contains('button','确认交卷').click();cy.contains('h2',/本次结果 [01] \/ 10/).should('be.visible');cy.screenshot('ielts-map-result');
 });
 it('prepares a four-part mixed paper with 40 numbered slots and no answer leak',()=>{
  // Four sets of plan/script/questions/blind/review, then up to four dialogues.
  fixtureLimit('deepseek', { requestsPerMinute: 4 * 5, tokensPerDay: 300000 });
  fixtureLimit('doubao', { requestsPerMinute: 80, charactersPerDay: 300000 });
  cy.intercept('POST', '**/api/ielts-listening/attempts').as('paper');
  openNewMaterial();cy.contains('button', /^四部分/).click();cy.get('.ielts-setup-fields select').eq(0).select('mixed');cy.contains('button','生成原创材料').click();cy.contains('button','开始作答',{timeout:30000}).click();
  cy.wait('@paper').then(({ response }) => {
   const paper = response?.body.data.material;
   expect(paper).to.include({ status: 'ready', reviewedParts: 4, completedParts: 4 });
   expect(paper.sections).to.have.length(4);
   expect(JSON.stringify(paper)).not.to.match(/"(answers|evidence|transcript|scoringKeys|audioIds)":/);
  });
  checkFullPaperNavigation();
  cy.get('.ielts-group').should('not.contain.text','The booking is on Monday.');cy.get('button[aria-label="第31题 未答"]').click();cy.contains('h2','Part 4').scrollIntoView().should('be.visible');cy.screenshot('ielts-mixed-part-four');
 });
 it('keeps private attempts inaccessible to a second student and guards admin operations',()=>{
  post('/ielts-listening/materials', {
   requestId: crypto.randomUUID(), topic: 'Booking', parts: 'single', part: 1, kind: 'completion',
  }).then(({ body }) => {
   const materialId = body.data.id;
   const draft = () => ({ requestId: crypto.randomUUID(), materialId, mode: 'training' });
   cy.request({ method: 'POST', url: '/api/ielts-listening/attempts', body: draft(), failOnStatusCode: false })
    .its('status').should('eq', 409);
   return post('/ielts-listening/materials/' + materialId + '/prepare').then(({ body: prepared }) => {
    expect(prepared.data).to.include({ id: materialId, status: 'ready', completedParts: 1 });
    return post('/ielts-listening/attempts', draft());
   });
  }).then(({ body }) => {
   const attempt = '/api/ielts-listening/attempts/' + body.data.id;
   cy.request(attempt).its('body.data.id').should('eq', body.data.id);
   cy.request({ url: attempt + '/audio/0', encoding: 'binary', log: false })
    .then(({ headers }) => expect(headers['content-type']).to.match(/^audio\//));
   loginTestAccount({ username: 'automation_other', password: f.account.password });
   cy.request({ url: attempt, failOnStatusCode: false }).its('status').should('eq', 404);
   cy.request({ url: attempt + '/audio/0', failOnStatusCode: false }).its('status').should('eq', 404);
   cy.clearCookie('admin_token');
   cy.request({ url: '/api/admin/ielts-listening/materials', failOnStatusCode: false }).its('status').should('eq', 401);
  });
 });
 it('exposes preparation retry after a supplier failure without losing the material',()=>{
  cy.request('PUT','/api/admin/ai-services/deepseek',{enabled:false});
  openNewMaterial();cy.contains('button', /^Part 1/).click();cy.get('.ielts-setup-fields select').eq(0).select('completion');cy.contains('button','生成原创材料').click();
  cy.contains('button','重试准备',{timeout:10000}).should('be.visible');
  cy.request('PUT','/api/admin/ai-services/deepseek',{enabled:true});cy.contains('button','重试准备').click();cy.contains('button','开始作答',{timeout:30000}).should('be.visible');
 });
 it('automatically submits a played simulation after the two-minute check window',()=>{
  openNewMaterial();cy.contains('button', /^Part 1/).click();cy.get('.ielts-setup-fields select').eq(0).select('completion');cy.get('.ielts-mode select').select('simulation');
  cy.contains('button','生成原创材料').click();cy.contains('button','开始作答',{timeout:30000}).click();cy.contains('button','开始听力').should('be.enabled').click();
  cy.contains('[role="timer"]','检查时间',{timeout:10000}).should('be.visible');
  cy.contains('button','0.8× 慢速').should('not.exist');
  // Use the server deadline with real playback,
  // a real check window and the persisted submission receipt, never a fake Date.
  let attemptUrl: string;
  let deadline: number;
  cy.location('search').then(search => {
    const id = new URLSearchParams(search).get('attempt');
    expect(id).to.be.a('string').and.not.be.empty;
    attemptUrl = '/api/ielts-listening/attempts/' + id;
    return cy.request(attemptUrl);
  }).then(({body}) => {
    const {status, segmentStartedAt, result, material, played} = body.data;
    deadline = body.data.deadline;
    expect(body.data).to.include({ mode: 'simulation', interrupted: false });
    expect(played).to.eq(material.sections[0].audioCount).and.be.greaterThan(0);
    expect(status).to.eq('checking');
    expect(result).to.be.null;
    expect(deadline - segmentStartedAt, 'two minutes after final segment').to.be.within(120000, 120100);
  });
  cy.contains('[role="timer"]', /检查时间 0:0[1-5]/, { timeout: 135000 }).should('be.visible');
  cy.get('#ielts-answer-1').should('be.enabled');
  cy.contains('h2','本次结果 0 / 10',{timeout:10000}).should('be.visible');
  cy.contains('一次播放模拟（按播放器记录）').should('be.visible');
  cy.then(() => cy.request(attemptUrl)).then(({ body }) => {
   expect(body.data).to.include({ mode: 'simulation', status: 'submitted', interrupted: false, deadline });
   expect(body.data.submittedAt, 'automatically submitted after the server deadline').to.be.at.least(deadline);
   expect(body.data.assists).to.deep.eq({ replays: 0, slow: false });
   expect(body.data.result).to.include({ score: 0, total: 10 });
  });
 });

});
