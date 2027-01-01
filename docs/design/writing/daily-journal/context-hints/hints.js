// Standalone interaction study. All examples are local and synthetic.
import {Schema} from 'prosemirror-model'
import {EditorState,Plugin,TextSelection} from 'prosemirror-state'
import {EditorView,Decoration,DecorationSet} from 'prosemirror-view'
import {baseKeymap,toggleMark} from 'prosemirror-commands'
import {history,undo,redo,undoDepth,redoDepth,closeHistory} from 'prosemirror-history'
import {keymap} from 'prosemirror-keymap'
const $=id=>document.getElementById(id)
const editor=$('editor'),panel=$('panel'),choices=$('choices'),app=$('app')
const schema=new Schema({nodes:{doc:{content:'paragraph+'},paragraph:{content:'text*',toDOM:()=>['p',0],parseDOM:[{tag:'p'}]},text:{}},marks:{
 strong:{toDOM:()=>['strong',0],parseDOM:[{tag:'strong'},{tag:'b'}]},
 em:{toDOM:()=>['em',0],parseDOM:[{tag:'em'},{tag:'i'}]}
}})
const example=[
 'The road to the lake was 曲折 but beautiful. We stopped twice to take photos.',
 'This trip was full of 曲折. We missed the first bus and got caught in the rain.',
 'I felt 踏实 when I finally saw the lights of our cabin.',
 'By the time we arrived, I was very tired.'
]
const snippets={
 road:[['winding','蜿蜒的','用来形容道路蜿蜒，写的是路的形状。'],['twisty','弯道很多的','更口语，强调一路上有很多弯。']],
 trip:[['twists and turns','意想不到的波折','接在 full of 后面，表示这趟旅程一波三折。'],['setbacks','挫折，阻碍','更强调事情不顺，语气偏负面。']],
 '踏实':[['relieved','松了一口气','前面用 felt。看到灯光后，原来的担心消失了。'],['at ease','安心，放松','更侧重安稳的状态，适合写渐渐平静下来的感觉。']],
 'very tired':[['exhausted','筋疲力尽的','比 very tired 程度更强，突出一路奔波后的疲惫。'],['worn out','累坏了','更像在和朋友聊天，适合日记。']],
 'beautiful':[['stunning','美得令人惊叹的','比 beautiful 更强调第一眼的震撼。'],['scenic','沿途风景优美的','用来描述沿途有好风景的路线。']],
 'tired':[['weary','疲倦的','语气更舒缓，能接在 very 后面。']],
 '回顾':[['Looking back on','回想起','放在句首，后面可以直接接年份或经历。']],
 '辛酸':[['heartache','心酸，难过','强调内心的苦楚。'],['hardship','艰辛','侧重经历的困难。']]
}
function samples(q){
 if(q.word==='曲折'){
  if(/full of\s*$/i.test(q.left))return snippets.trip
  if(/\b(road|path|trail|river|street|lane|route)\b/.test(q.sentence.toLowerCase()))return snippets.road
  return []
 }
 return Object.hasOwn(snippets,q.word) && !['road','trip'].includes(q.word) ? snippets[q.word] : []
}
function el(tag,cls,value){
 const n=document.createElement(tag);if(cls)n.className=cls;if(value!=null)n.textContent=value;return n
}
function button(title,callback,cls=''){
 const b=el('button',cls,title);b.onclick=callback;return b
}
const narrow=()=>app.clientWidth<=630
let active=null,timer,view,noticeTimer,changed=false
const marker=new Plugin({props:{
 decorations(state){
  const ranges=[]
  state.doc.descendants((p,pos)=>{
   if(!p.isTextblock)return
   for(const m of p.textContent.matchAll(/[\p{Script=Han}]+/gu)){
    const start=pos+1+m.index
    ranges.push(Decoration.inline(start,start+m[0].length,{class:'hanzi','data-start':String(start)}))
   }
  })
  if(active && active.doc===state.doc)ranges.push(Decoration.inline(active.from,active.to,{class:'target'}))
  return DecorationSet.create(state.doc,ranges)
 },
 handleClick(v,pos,e){
  const hit=e.target.closest('[data-start]')
  if(!hit||v.composing||!v.editable)return false
  const start=Number(hit.dataset.start)
  queueMicrotask(()=>openHint(start))
  return true
 }
}})
function makeState(){
 return EditorState.create({schema,doc:schema.node('doc',null,example.map(s=>schema.node('paragraph',null,[schema.text(s)]))),
  plugins:[history(),marker,keymap({'Mod-z':undo,'Mod-y':redo,'Shift-Mod-z':redo,'Mod-b':toggleMark(schema.marks.strong),'Mod-i':toggleMark(schema.marks.em)}),keymap(baseKeymap)]})
}
view=new EditorView(editor,{state:makeState(),attributes:{role:'textbox','aria-label':'英文日记正文','aria-multiline':'true','aria-describedby':'tip',spellcheck:'false'},
 dispatchTransaction(tr){
  const state=view.state.apply(tr)
  if(tr.docChanged){
   changed=true;clearNotice()
   if(active){dismiss(false);notify('文字已更改，请重新选择。')}
  }
  view.updateState(state);refresh()
 }
})
let editedHere=false
view.dom.addEventListener('focus',()=>{editedHere=true})
function refresh(){
 const s=view.state
 $('counter').textContent=(s.doc.textContent.match(/[a-z]+(?:['’-][a-z]+)*/gi)||[]).length+' 词'
 $('undoBtn').disabled=!undoDepth(s);$('redoBtn').disabled=!redoDepth(s)
 for(const [id,type] of [['bold',schema.marks.strong],['italicize',schema.marks.em]]){
  const {from,to,$from,empty}=s.selection
  $(id).setAttribute('aria-pressed',empty?!!type.isInSet(s.storedMarks||$from.marks()):s.doc.rangeHasMark(from,to,type))
 }
}
function clearNotice(){clearTimeout(noticeTimer);$('notice').replaceChildren()}
function notify(msg,withUndo=false){
 clearNotice();$('notice').append(el('span','',msg))
 if(withUndo)$('notice').append(button('撤销',()=>run(undo)))
 noticeTimer=setTimeout(clearNotice,5500)
}
function run(fn){if(view.composing)return;fn(view.state,view.dispatch,view);view.focus()}
function getTarget(start){
 const {doc,selection}=view.state
 const a=start==null?selection.$from:doc.resolve(start)
 if(!a.parent.isTextblock||start==null&&!a.sameParent(selection.$to))return
 const text=a.parent.textContent
 let lo=a.parentOffset,hi=start==null?selection.$to.parentOffset:lo
 if(lo===hi){
  const tokens=[...text.matchAll(/[\p{Script=Han}]+|[a-zA-Z]+(?:['’-][a-zA-Z]+)*/gu)]
  const m=tokens.find(m=>lo>=m.index&&lo<m.index+m[0].length)
   ?? tokens.find(m=>lo===m.index+m[0].length)
  if(!m)return
  lo=m.index;hi=lo+m[0].length
 }
 while(lo<hi&&/\s/.test(text[lo]))lo++
 while(hi>lo&&/\s/.test(text[hi-1]))hi--
 if(lo>=hi||hi-lo>60||/[.!?。！？]/.test(text.slice(lo,hi)))return
 const boundary=i=>/[!?。！？]/.test(text[i])||(text[i]==='.'&&!( /\d/.test(text[i-1]) && /\d/.test(text[i+1]) ))
 let first=lo,last=hi
 while(first>0&&!boundary(first-1))first--
 while(last<text.length&&!boundary(last++)){}
 const left=text.slice(first,lo).trimStart(),right=text.slice(hi,last).trimEnd()
 const word=text.slice(lo,hi),sentence=left+word+right
 if(sentence.length>400)return
 return {from:a.start()+lo,to:a.start()+hi,doc,left,word,right,sentence,whole:doc.textBetween(0,doc.content.size,' ').trim()===sentence.trim()}
}
function quote(q){
 const line=el('p','quote')
 line.append(q.left,el('mark','',q.word),q.right);return line
}
function dismiss(focus=true){
 clearTimeout(timer);active=null
 if(panel.open)panel.close()
 view.updateState(view.state)
 if(focus)view.focus()
}
function place(){
 if(!panel.open)return
 const r=app.getBoundingClientRect(),vv=window.visualViewport
 const top=vv?.offsetTop??0,bottom=top+(vv?.height??innerHeight)
 panel.style.maxHeight=Math.max(110,bottom-top-18)+'px'
 if(narrow()){
  panel.style.width=r.width+'px';panel.style.left=r.left+'px'
  panel.style.top=Math.max(top+8,(app.classList.contains('phone')&&innerWidth>630?Math.min(bottom,r.bottom):bottom)-panel.offsetHeight)+'px'
  return
 }
 panel.style.width=''
 const b=active?view.coordsAtPos(active.from):$('suggest').getBoundingClientRect()
 const h=panel.offsetHeight,w=panel.offsetWidth
 const end=active?view.coordsAtPos(active.to):b
 const below=b.bottom+14,above=b.top-h-14
 let x=b.left-44,y=below
 if(below+h>bottom-12){
  if(above>top+10)y=above
  else if(end.top===b.top && (end.right+w+32<=innerWidth||b.left>=w+32)){
   x=end.right+w+32<=innerWidth?end.right+16:b.left-w-16
   y=b.top-h*.25
  }else y=top+(bottom-top-h)/2
 }
 panel.style.left=Math.min(innerWidth-w-16,Math.max(16,x))+'px'
 panel.style.top=Math.max(top+8,Math.min(bottom-h-8,y))+'px'
}
function show(items,focus){
 choices.replaceChildren(...items)
 if(!panel.open)panel.showModal()
 panel.scrollTop=0;place()
 ;(focus||$('label')).focus({preventScroll:true})
}
function openHint(start){
 if(view.composing||active||panel.open||!view.editable)return
 clearNotice()
 if(start==null && view.state.selection.empty && !view.hasFocus() && !editedHere){
  const hit=editor.querySelector('[data-start]')
  if(hit)start=Number(hit.dataset.start)
 }
 const q=getTarget(start)
 if(!q){
  show([el('p','msg','请把光标放在词旁，或在同一句里选中一个词或短语。'),el('p','foot','示例支持「曲折」「踏实」和 very tired。')])
  return
 }
 active=q;view.updateState(view.state);view.dom.blur()
 consent(q)
}
function consent(q){
 const send=button('获取建议',()=>request(q),'solid')
 const row=el('div','row');row.append(button('取消',()=>dismiss()),send)
 const scope=el('p','send','只发送上面这句话和标出的位置。标题、其他句子和附件不会发送。')
 if(q.whole)scope.prepend(el('strong','warn','这篇日记只有一句，发送范围包括全部正文。'))
 show([quote(q),scope,el('p','caution','这句话可能含有个人信息，AI 服务商可能保留收到的内容。'),row,el('p','demo','当前为离线示例，不会发送任何文字。')],send)
}
function request(q){
 if(active!==q)return
 show([quote(q),el('p','loading','正在根据这句话找表达…')])
 timer=setTimeout(()=>{
  if(active!==q||q.doc!==view.state.doc)return
  if(location.hash==='#retry'&&!q.retried){
   q.retried=true
   const retry=button('重试',()=>consent(q),'solid')
   show([quote(q),el('p','send','这次没连上，原文没有改动。'),retry],retry);return
  }
  const options=samples(q)
  if(!options.length){
   const back=button('继续写',()=>dismiss(),'solid')
   show([quote(q),el('p','send','离线示例还没有这处的建议。试试原文中的「曲折」「踏实」，或选中 very tired。'),back],back);return
  }
  const results=el('div','result')
  for(const [word,meaning,reason] of options){
   const item=button('',()=>apply(q,word));item.setAttribute('aria-label','替换为 '+word+'，'+meaning+'。'+reason+' '+q.left+word+q.right)
   const copy=el('span','copy')
   copy.append(el('b','',word),el('span','meaning',meaning),el('span','reason',reason))
   const preview=el('span','preview')
   preview.append(q.left,el('strong','',word),q.right)
   copy.append(preview)
   item.append(copy,el('span','apply','替换'));results.append(item)
  }
  show([quote(q),el('p','category','选择合适的表达'),results,el('p','foot','离线示例 · 只改这一处，替换后可以撤销')])
 },460)
}
function apply(q,word){
 const s=view.state
 if(active!==q||q.doc!==s.doc||s.doc.textBetween(q.from,q.to)!==q.word||!view.editable){
  dismiss(false);notify('原文已变化，请重新选择。');return
 }
 const marks=s.doc.resolve(q.from).marksAcross(s.doc.resolve(q.to))||[]
 const tr=closeHistory(s.tr).replaceWith(q.from,q.to,schema.text(word,marks))
 tr.setSelection(TextSelection.create(tr.doc,q.from+word.length))
 dismiss(false)
 view.dispatch(tr.scrollIntoView());view.dispatch(closeHistory(view.state.tr))
 view.focus();notify('已替换为 '+word,true)
}
panel.addEventListener('cancel',e=>{e.preventDefault();dismiss()})
panel.onclick=e=>{if(e.target===panel){const b=panel.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dismiss()}}
$('quit').onclick=()=>dismiss()
for(const [id,fn] of [['bold',toggleMark(schema.marks.strong)],['italicize',toggleMark(schema.marks.em)],['undoBtn',undo],['redoBtn',redo],['suggest',null]]){
 $(id).onmousedown=e=>e.preventDefault();$(id).onclick=()=>fn?run(fn):openHint()
}
$('openJournal').onclick=()=>route(false)
$('backBtn').onclick=()=>route(true)
function route(tools){
 if(panel.open)dismiss(false)
 $('tools').hidden=!tools;$('journal').hidden=tools
 document.querySelector('.phonebar').hidden=tools
 if(tools)$('openJournal').focus({preventScroll:true})
}
function setPhone(enabled){
 route(false)
 app.classList.toggle('phone',enabled)
 $('mode').innerHTML=enabled?'<svg aria-hidden="true"><use href="#desktop"/></svg>电脑预览':'<svg aria-hidden="true"><use href="#phone"/></svg>手机预览'
}
$('mode').onclick=()=>setPhone(!app.classList.contains('phone'))
function reset(){
 view.updateState(makeState());changed=false;editedHere=false;refresh();clearNotice()
}
$('confirm').onclick=()=>{$('resetAsk').close();reset()}
$('cancel').onclick=()=>$('resetAsk').close()
$('reset').onclick=$('resetPhone').onclick=()=>changed?$('resetAsk').showModal():reset()
addEventListener('resize',()=>{if($('journal').hidden&&!narrow())route(false);place()})
window.visualViewport?.addEventListener('resize',place)
window.visualViewport?.addEventListener('scroll',place)
if(location.hash==='#phone')setPhone(true)
if(location.hash==='#tools'){setPhone(true);route(true)}
if(location.hash==='#readonly'){
 setPhone(true)
 view.setProps({editable:()=>false})
 $('suggest').disabled=$('resetPhone').disabled=$('reset').disabled=true
 $('tip').textContent='这篇日记包含手机暂不支持的格式或附件，请在电脑或 iPad 上编辑。'
 $('tip').classList.add('readonly')
 document.querySelector('.toolbar').before($('tip'))
 $('mode').hidden=true
}
refresh()
