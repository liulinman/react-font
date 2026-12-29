// Real isolated NestJS/MySQL, retaining user content and existing APIs.
describe('Dictionary and documentation notebook',()=>{
 beforeEach(()=>{cy.task('resetDatabase',null,{timeout:60000}).then(value=>{const account=(value as {account:{username:string;password:string}}).account;cy.request('POST','/api/user/captcha',{}).then(({body})=>{cy.request({method:'POST',url:'http://127.0.0.1:13317/__automation/account/captcha',body:{captchaId:body.data.captchaId},log:false});cy.request({method:'POST',url:'/api/user/login',body:{...account,captchaId:body.data.captchaId,captchaCode:'ABCDE'},log:false}).its('body.code').should('eq',200);});});cy.viewport(1440,900);});
 it('DICT-01 reads every persisted word field and edits without a table',()=>{
 cy.request('POST','/api/english/filterWordList',{page:1,pageSize:10}).then(({body})=>{const word=body.data.list[0];cy.request('POST','/api/english/updateEnglishWord',{id:word.id,englishWord:word.englishWord,englishChinese:word.englishChinese,englishType:word.englishType,englishLevel:word.englishLevel,englishNote:'# Learning note\n**Keep the whole note.**\nSecond line.',englishReference:'Dictionary test source',englishPartSpeech:[2,3]});});
 cy.visit('/englishWorld/words');cy.get('.word-dictionary').should('be.visible');cy.get('.word-dictionary table').should('not.exist');cy.get('.word-dictionary-detail').should('contain','Keep the whole note.').and('contain','Dictionary test source').and('contain','添加时间').and('contain','更新时间').and('contain','覆盖次数').and('contain','词条编号');cy.get('.word-dictionary-meaning').should('contain','名词').and('contain','形容词');cy.screenshot('dictionary-production-1440');
 cy.get('.word-dictionary-head').contains('button','编辑词条').click();cy.get('.ant-modal #englishChinese').clear().type('保留其他字段的新释义');cy.contains('.ant-modal-footer button','保存词条').click();cy.get('.word-dictionary-meaning').should('contain','保留其他字段的新释义');cy.reload();cy.get('.word-dictionary-detail').should('contain','Keep the whole note.').and('contain','Dictionary test source');cy.get('.word-dictionary-index input[type=checkbox]').first().check();cy.contains('button','批量操作').click();
 cy.contains('[role="menuitem"]','生成语境题').should('be.visible');
 cy.get('.word-library-count').click();
 cy.get('button[aria-label="更多工具"]').should('not.exist');
 cy.contains('制作复习手册').should('not.exist');
 cy.contains('button','下载单词').should('be.visible');
 cy.viewport(1100,850);cy.document().then(doc=>expect(doc.documentElement.scrollWidth).lte(1100));cy.screenshot('dictionary-production-1100');
 });
 it('NOTE-01 reads safe Markdown with real outline and persists edits with list context',()=>{
 cy.request('POST','/api/knowledge-notes',{requestId:crypto.randomUUID(),title:'文档阅读验收',body:'## 持续动作\nI was reading **while** she was cooking.\n## 瞬间事件\nI was reading when the phone rang.\n\n| A | B |\n| - | - |\n| 保留 | 表格 |',category:'语法',examples:'原始例句',source:'真实隔离来源',wordIds:[]}).then(({body})=>{
 const id = body.data.id;
 const base = '/englishWorld/knowledge-notes';
 const detail = base + '/' + id;
 cy.visit(detail + '?q=' + encodeURIComponent('文档'));
 cy.get('.knowledge-reader-pane').should('be.visible');
 cy.get('.knowledge-list-pane').should('not.be.visible');
 cy.get('.document-outline').should('be.visible').and('contain', '持续动作').and('contain', '瞬间事件');
 cy.get('.knowledge-body strong').should('contain', 'while');
 cy.get('.knowledge-body table').should('contain', '表格');
 cy.contains('.document-outline a', '瞬间事件').then(($link) => {
   cy.contains('.knowledge-body h2', '瞬间事件').invoke('attr', 'id')
     .should('eq', $link.attr('href')!.slice(1));
   cy.wrap($link).click();
 });
 cy.location('pathname').should('eq', detail);
 cy.get('.knowledge-reader-pane').scrollTo('top');
 cy.screenshot('notes-production-focus');
 cy.contains('button', '展开笔记列表').should('have.attr', 'aria-expanded', 'false');
 cy.contains('button', '展开笔记列表').click();
 cy.get('.knowledge-list-pane').should('be.visible');
 cy.get('[aria-label="搜索知识笔记"]').should('be.visible').and('have.value', '文档');
 cy.get('.knowledge-reader-pane').should('be.visible');
 cy.screenshot('notes-production-1440');
 cy.contains('button', '全宽阅读').click();
 cy.get('.knowledge-list-pane').should('not.be.visible');
 cy.contains('.knowledge-reader-pane a', '返回列表').click();
 cy.location('pathname').should('eq', base);
 cy.get('[aria-label="搜索知识笔记"]').should('be.visible').and('have.value', '文档');
 cy.contains('.knowledge-list-pane a', '文档阅读验收').click();
 cy.location('pathname').should('eq', detail);
 cy.get('.knowledge-list-pane').should('not.be.visible');
 cy.contains('.knowledge-reader-pane a', '编辑').click();
 cy.get('#knowledge-body').type('{moveToEnd}\n原文末尾保留。');
 cy.contains('button', '保存').click();
 cy.get('.knowledge-body').should('contain', '原文末尾保留。');
 cy.reload();
 cy.get('.knowledge-body').should('contain', '原文末尾保留。');
 cy.get('.knowledge-body table').should('contain', '表格');
 cy.get('.knowledge-article').should('contain', '真实隔离来源').and('contain', '原始例句');
 cy.viewport(1100,850);
 cy.document().then(doc=>expect(doc.documentElement.scrollWidth).lte(1100));
 cy.screenshot('notes-production-1100');
 });
 });
 it('IMAGE-01 retains fields on unavailable storage and saves an explicit image URL',()=>{
 cy.visit('/englishWorld/words');cy.get('.word-dictionary-head').contains('button','编辑词条').click();cy.get('input[type=file]').selectFile('public/brand/freewing-symbol.png',{force:true});cy.get('.word-image-picker [role=alert]').should('contain','上传失败');cy.get('.ant-modal #englishWord').should('have.value','resilient');cy.contains('.word-image-picker button','图片链接').click();cy.get('[aria-label="图片链接"]').type('http://127.0.0.1:13318/brand/freewing-symbol.png');cy.contains('button','使用链接').click();cy.get('.word-image-picker img').should('be.visible');cy.screenshot('word-image-production');cy.contains('.word-image-picker button','移除图片').click();cy.get('.word-image-picker img').should('not.exist');cy.get('[aria-label="图片链接"]').clear().type('http://127.0.0.1:13318/brand/freewing-symbol.png');cy.contains('button','使用链接').click();cy.contains('.ant-modal-footer button','保存词条').click();cy.get('.word-dictionary-image img').should('be.visible');cy.reload();cy.get('.word-dictionary-image img').should('be.visible');
 });
});
