'use strict';
const $ = id => document.getElementById(id);
const icon = (name,cls='') => '<svg aria-hidden="true" class="'+cls+'"><use href="#'+name+'"/></svg>';
const lines = [
  ['yesterday,I go for a walk by the river with my sister.', 'The air was cold, but the sun felt warm on my face.'],
  ['We stoped on the bridge to watch the boats.', 'My sister took a photo of two ducks swimming side by side.'],
  ['We returned back home just before sunset.', 'I felt calmer than I had all week.']
];
const sample = lines.flat();
const issues = [
  [0,'语法 · 过去时','go','went','这里的 yesterday 表明散步发生在昨天。go 的一般过去式是 went。'],
  [0,'格式 · 句首大写','yesterday','Yesterday','英文句子的第一个单词首字母要大写。'],
  [0,'格式 · 标点空格',',I',', I','逗号后通常留一个空格，把时间和后面的主语隔开。'],
  [2,'拼写 · 动词变化','stoped','stopped','stop 变成过去式时，要先双写结尾的 p，再加 ed。'],
  [4,'表达 · 可以保留','returned back','returned','return 已经有“返回”的意思。去掉 back 更简洁，原句的意思不变。',true]
].map(([sentence,type,from,to,why,optional],id)=>({sentence,type,from,to,why,optional,id}));
let text, selected, stage, scope, approved, acted, done, skipped, stack, at, timer, latest, query;
const pending=()=>issues.filter(p=>approved.includes(p.sentence)&&!done.has(p.id)&&!skipped.has(p.id));
const ready=()=>stage==='review'||stage==='complete';
const active=()=>stage==='review'?pending()[at]:null;
function wholeText(){let i=0;return lines.map(group=>'<p>'+group.map(()=>text[i++]).join(' ')+'</p>').join('')}
function showPaper(){
 const current=active();
 let index=0;
 $('body').innerHTML=lines.map(group=>'<p>'+group.map(()=>{
   const n=index++, highlight=current?.sentence===n||(stage==='preview'&&scope==='one'&&selected===n);
   let inner=text[n];
   if (ready()) {
     const items=pending().filter(p=>p.sentence===n).map(i=>({...i,pos:inner.indexOf(i.from)})).filter(i=>i.pos>=0).sort((a,b)=>b.pos-a.pos);
     for(const item of items) inner=inner.slice(0,item.pos)+'<mark class="'+(item.id===current?.id?'pick':'')+'">'+item.from+'</mark>'+inner.slice(item.pos+item.from.length);
   }
   return '<button type="button" class="sentence '+(highlight?'selected':'')+'" data-s="'+n+'" aria-pressed="'+highlight+'">'+inner+'</button>';
 }).join(' ')+'</p>').join('');
 $('count').textContent=text.join(' ').split(/\s+|,/).filter(Boolean).length+' 词';
 $('undo').disabled=!stack.length||stage==='waiting';
 $('review').setAttribute('aria-expanded',String(stage!=='closed'&&stage!=='word'));
 $('inspector').hidden=stage==='closed';
 $('work').classList.toggle('open',stage!=='closed');
 $('heading').textContent=stage==='word'?'AI 用词':'AI 检查';
 $('hint').textContent=latest||(
 stage==='closed'?'点一句英文预览，或用「AI 检查」查看当前句。':
 stage==='word'?'用词和检查分开操作。':'离线示例 · 只修改你采纳的地方。');
 if(highlighted())focusSentence();
}
const highlighted=()=>document.querySelector('.sentence.selected');
function focusSentence(){
 const node=highlighted(),scroller=$('scroll');if(!node)return;
 const rect=node.getBoundingClientRect(),view=scroller.getBoundingClientRect();
 if(rect.top<view.top+8||rect.bottom>view.bottom-8)scroller.scrollTop+=rect.top-view.top-12;
}
const btn=(id,label,cls='')=>'<button type="button" data-do="'+id+'" class="'+cls+'">'+label+'</button>';
const tip=msg=>'<div class="notice">'+icon('lock')+'<span>'+msg+'</span></div>';
function render(focus=false) {
 showPaper();
 const panel=$('panel');
 if(stage==='closed'){panel.replaceChildren();return}
 let content='',actions='';
 if(stage==='preview'){
  const all=scope==='all';
  content='<div class="switch" role="group" aria-label="检查范围"><button data-do="one" aria-pressed="'+!all+'">当前句</button><button data-do="all" aria-pressed="'+all+'">整篇正文</button></div>'+
   '<p class="caption">'+(all?'将发送以下全部正文 · 3 段':'将发送以下一句 · 可点原文换句')+'</p>'+
   '<blockquote tabindex="0" lang="en">'+(all?wholeText():text[selected])+'</blockquote>'+
   '<p class="reviewText">检查语法、拼写、大小写、标点和空格。你可以逐条决定是否修改。</p>';
  actions=btn('cancel','取消')+btn('send',all?'发送正文并检查':'发送本句并检查','primary');
 }else if(stage==='waiting'){
  content='<p class="wait">正在检查'+(scope==='all'?'正文':'这句话')+'…</p>';actions=btn('cancel','取消检查');
 }else if(stage==='failure'){
  content='<p class="reviewText">这次没能完成检查，原文已保留。</p><p class="helper">重新预览后，由你决定是否再次发送。</p>';actions=btn('cancel','关闭')+btn('preview','重新预览','primary');
 }else if(stage==='word'){
  content='<p class="reviewText">写到一半想不起单词时，选中词语再点「AI 用词」。</p><p class="helper">这份示例只演示写完后的检查。</p>';
  actions=btn('cancel','继续写')+btn('preview','预览检查范围','primary');
 }else if(stage==='review'){
  const item=active(), group=pending(), n=group.length;
  content='<div class="row"><span class="type '+(item.optional?'optional':'')+'">'+item.type+'</span><div class="nav">'+
    (n>1?'<button data-do="prev" aria-label="上一处">'+icon('chev','prev')+'</button>':'')+
    '<span aria-label="第 '+(at+1)+' 处，共 '+n+' 处">'+(at+1)+' / '+n+'</span>'+
    (n>1?'<button data-do="next" aria-label="下一处">'+icon('chev')+'</button>':'')+'</div></div>'+
   '<div class="change" lang="en"><del>'+item.from+'</del><span class="arrow" aria-label="改为">→</span><ins>'+item.to+'</ins></div>'+
   '<p class="reviewText">'+item.why+'</p><p class="caption">仅修改这一处</p>'+
   '<p class="preview" lang="en">'+text[item.sentence].replace(item.from,'<ins>'+item.to+'</ins>')+'</p>'+
   '<p class="caption">'+(scope==='all'?'整篇正文':'当前句')+' · 还有 '+n+' 处待看</p>';
  actions=btn('skip','忽略','secondary')+btn('take',icon('tick')+'采纳','primary');
 }else if(stage==='complete'){
  content='<p class="done">'+icon('tick')+(acted?'这次检查已完成':'没有发现明显问题')+'</p>'+
    '<p class="reviewText">'+(acted?'采纳 '+(done.size-query)+' 处，忽略 '+skipped.size+' 处。':'本次已检查'+(scope==='all'?'整篇正文。':'当前句。'))+'</p>'+
    '<p class="helper">'+(done.size>query?'如果改得不合适，点「撤销」可逐步恢复。':'原文没有改动。')+'</p>';
  actions=(scope==='one'&&selected<text.length-1?btn('advance','预览下一句'):'')+btn('cancel','返回日记','primary');
 }
 const warning=stage==='preview'?tip((scope==='all'?'将发送整篇正文。':'只发当前句。')+'不含标题、图片、图注或附件。AI 服务商可能保留发送的文字。'):'';
 panel.innerHTML='<div class="content">'+content+'</div>'+warning+'<div class="actions">'+actions+'</div>';
 if(focus)$('heading').focus({preventScroll:true});
 focusSentence();
}
function stop(){clearTimeout(timer);timer=null}
function preview(){stop();latest='';stage='preview';scope='one';approved=[];skipped=new Set();at=0;render(true)}
function closePanel(){stop();stage='closed';render();$('review').focus({preventScroll:true})}
function reset(){
 stop();text=sample.slice();selected=0;done=new Set();skipped=new Set();approved=[];stack=[];at=0;latest='';scope='one';stage='closed';$('scroll').scrollTop=0;render()
}
function undo(){
 if(!stack.length||stage==='waiting')return;
 const p=stack.pop(); text[p.sentence]=p.old;done.delete(p.id);selected=p.sentence;
 latest='已撤销上一处修改。';
 if(ready()&&approved.includes(p.sentence)&&done.size>=query){stage='review';at=pending().findIndex(i=>i.id===p.id);acted=Math.max(0,acted-1)}
 else {stage='closed';approved=[]}
 render(ready())
}
$('body').onclick=e=>{
 const el=e.target.closest('[data-s]');if(!el||stage==='waiting')return;
 selected=Number(el.dataset.s);
 if(ready()){
  const j=pending().findIndex(i=>i.sentence===selected&&(!e.target.matches('mark')||e.target.textContent===i.from));
  if(j>=0){at=j;render(true);return}
 }
 preview()
};
$('review').onclick=()=>{if(stage==='waiting')return;if(ready()||stage==='preview')closePanel();else preview()};
$('vocab').onclick=()=>{if(stage!=='waiting'){stage='word';render(true)}};
$('close').onclick=closePanel;$('undo').onclick=undo;
$('reset').onclick=reset;
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&stage!=='closed'){e.preventDefault();closePanel()}
 if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'&&stack.length){e.preventDefault();undo()}
});
let fail=location.hash==='#retry';
$('panel').onclick=e=>{
 const cmd=e.target.closest('[data-do]')?.dataset.do;
 if(!cmd)return;
 if(cmd==='cancel')return closePanel();
 if(cmd==='preview')return preview();
 if(cmd==='advance'){selected++;return preview()}
 if(cmd==='one'||cmd==='all'){scope=cmd;render();$('panel').querySelector('[data-do='+cmd+']').focus({preventScroll:true});return}
 if(cmd==='send'&&stage==='preview'){
  approved=scope==='all'?text.map((_,i)=>i):[selected];skipped=new Set();acted=0;at=0;query=done.size;
  stage='waiting';render(true);
  timer=setTimeout(()=>{
   if(fail){stage='failure';fail=false}else stage=pending().length?'review':'complete';
   render(true)
  },500);return
 }
 if(stage!=='review')return;
 const n=pending().length;
 if(cmd==='prev'||cmd==='next'){at=(at+(cmd==='prev'?-1:1)+n)%n;render(true);return}
 if(cmd!=='take'&&cmd!=='skip')return;
 const p=active();acted++;
 if(cmd==='take'){
  stack.push({...p,old:text[p.sentence]});
  text[p.sentence]=text[p.sentence].replace(p.from,p.to);done.add(p.id);
  latest='已采纳 1 处，可撤销。'
 }else{skipped.add(p.id);latest='已忽略此处，原文保留。'}
 if(!pending().length)stage='complete';else at%=pending().length;
 render(true)
};
function device(){
 const narrow=$('app').classList.contains('phone');
 $('device').innerHTML=icon(narrow?'desktop':'phone')+(narrow?'电脑预览':'手机预览');focusSentence()
}
$('device').onclick=()=>{$('app').classList.toggle('phone');device()};
reset();device();
if(location.hash==='#phone')$('device').click();
if(location.hash!=='#start')preview();
