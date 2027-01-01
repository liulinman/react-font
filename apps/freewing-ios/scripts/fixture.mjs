// Local-only native integration fixture. Never connects to production.
import http from 'node:http';
import {isDeepStrictEqual} from 'node:util';

// Fixed ABCDE challenge for the offline login test. PNG at 2x the 112 × 46 pt display size.
const captchaPNG =
  'iVBORw0KGgoAAAANSUhEUgAAAOAAAABcBAMAAACFC6TcAAAAMFBMVEUaSJMoU5o2X6FEaqlRdbBfgbdtjL57l8WJo82XrtSluduz' +
  'xeLA0OnO2/Hc5/jq8v9F+aRnAAADxUlEQVR42u3YP2hTQRgA8O+l/6PWVwRx0tBBwcHGoYsKDVLUrR0ERzN1bQYd7NKC4CS27ko7' +
  'OQRKCi6WgLaD6BBNFxexNFC6CUna9E/SJE/vLvd99/6kuYfi4t3UHPfud3fvvu/uFZx/XMCABjSgAQ1oQAMa0IAGNOD/AP7I5XJf' +
  '6OfPHC9fPa0+37at0df4sy5abalNWnW8nAQmACBCPydBlMg9tdFLUXlT/l5rtep+Tm1WgMriCSBvsOUDAS5Qm3VZ99ADAtwKC9Z4' +
  'g/kAEK652/B5F70gjkEX3OcNxoLAblm3RHVjPrCrGA4s8waDQSDMiqqGTVV9PhBGwoHi0agLHBoSj50VVRWlJyj6wN5wYIo36HGB' +
  'jtN8y2pPK2PqffXOplmzqvNTcdH7BwIvT4mSbw/G+DOWB3ScOQDopyor7zg7rOUlBKcd57utvNcVUdch8JsAEKdRElihebNOL8qQ' +
  'PaOCzjZglSZY/b3PntL+ILCK27SOccOYARfoJGkj6YFsIp+UrYbgMW6HI9wrFewdwQLlKT2wBGAd07K4Zyje4QHO9RAHgeAB7Vw9' +
  'cIm9KdofBO5idO4jU8P3imCDtqkemGRvJQ7Q5QGbCXyxFRxPM51OL7tB9mwrMeqBNlvNFC6LADc3V5OU2vZcicHxgJM4MC2wziOL' +
  'Nc34U9sIgafagin8S8k0/W3BQ57uS0rSJ/CKowPO4bNa4C7Pe3uYQRTQmtEC2UkyoQ8W+OF7pHSpLOlVHXAlHLjAw7ZO6cJ1PE1r' +
  'giGWNCFCTLnWMHB8/Lpy+HVe0hCbhvWay+Vsuta04rCexIjuvGkIvJHmZbkdWFPWb96daXgKmZDgwF+KwwPw3VYkyJ8fdGcaJ5vN' +
  'vveAMYxhHbCsgIMesCRXsnMu3dIG1atJ1APiStJpceQ/LVjmAP3jKaWAPR5wV65kFSexj4vrOg+79cGYAloesCBn2MCQ3PCd+M04' +
  '7SgNsImxRqcaggmMBlte4BJ4k5PgunKb1ACr2Cdtbgl+oytaqnXT3KYjRICNN0pC0gErOLwF7IqB2ezqI6WrAv+qePBYCVcGRoZb' +
  '76JIYGRYlEwwWMLw28BrjZpLIe+L1oCbd1T/5r2EIy7j/lPBfv/eivrjaVofTOIk2Ibv8oHyUN7w9b7m+7zRAm0M2iqu1mRAzm/E' +
  'vB8uBFqL+mCdgpbHWsYN9hWx5Y6sy3hBazbEF3BNmYUt4yLZ6mh0pqg89FF8/77w5MRzd/PBeXLxj/9tcvzs/p0nefOPIQMa0IAG' +
  'NKABDWhAAxpQt/wCZu7eEH6SZw8AAAAASUVORK5CYII=';
const scenes = new Map();
const user = { id: 900001, username: 'ios-fixture', avatar: '' };
const words = [{id: 1, englishWord: 'serendipity', englishChinese: '意外的美好', englishLevel: 0}, {id: 2, englishWord: 'wander', englishChinese: '漫步', englishLevel: 1}];
// The editable library is separate from the deterministic dictation and history exercises.
// For expanded UI walkthroughs only, use FREEWING_LIBRARY_DEMO=1.
const demoWords = [
  {...words[0], englishPhonetic:'/ˌser.ənˈdɪp.ə.ti/', englishPartSpeech:[2],
    englishChinese:'意外发现美好事物的运气；机缘巧合',
    englishNote:'It was pure serendipity that we found this little bookshop.\n我们偶然发现了这家小书店，真是个惊喜。'},
  {...words[1], englishPhonetic:'/ˈwɒn.də/', englishPartSpeech:[1],
    englishChinese:'漫步，闲逛；走神', englishNote:'We wandered along the river after lunch.\n午饭后，我们沿着河边散步。'},
  {englishWord:'resilient', englishPhonetic:'/rɪˈzɪl.i.ənt/', englishPartSpeech:[3],
    englishChinese:'有韧性的；能迅速恢复的', englishLevel:2},
  {englishWord:'take part in', englishType:1, englishPhonetic:'/teɪk pɑːt ɪn/', englishPartSpeech:[1],
    englishChinese:'参加，参与', englishLevel:3},
  {englishWord:'perspective', englishPhonetic:'/pəˈspek.tɪv/', englishPartSpeech:[2],
    englishChinese:'观点，视角；透视法', englishLevel:1},
  {englishWord:'gradually', englishPhonetic:'/ˈɡrædʒ.u.ə.li/', englishPartSpeech:[4],
    englishChinese:'逐渐地，渐渐地', englishLevel:2},
  {englishWord:'sustainable', englishPhonetic:'/səˈsteɪ.nə.bəl/', englishPartSpeech:[3],
    englishChinese:'可持续的；能长期维持的', englishLevel:0},
  {englishWord:'in the long run', englishType:1, englishPartSpeech:[4],
    englishChinese:'从长远来看', englishLevel:2},
  {englishWord:'Could you say that again?', englishType:2,
    englishChinese:'能请你再说一遍吗？', englishLevel:3},
  {englishWord:'interdisciplinary', englishPhonetic:'/ˌɪn.təˈdɪs.ə.plɪ.nər.i/', englishPartSpeech:[3],
    englishChinese:'跨学科的，涉及多门学科的', englishLevel:0},
  {englishWord:'a turning point', englishType:1, englishPartSpeech:[2],
    englishChinese:'转折点，转机', englishLevel:1},
  {englishWord:'counterproductive', englishPhonetic:'/ˌkaʊn.tə.prəˈdʌk.tɪv/', englishPartSpeech:[3],
    englishChinese:'事与愿违的；适得其反的', englishLevel:0},
  {englishWord:'If the weather clears up before the last train leaves, we can still take the coastal route home.',
    englishType:2, englishChinese:'如果最后一班火车出发前天气放晴，我们还能沿海岸线回家。', englishLevel:1},
  {englishWord:'approach', englishPhonetic:'/əˈprəʊtʃ/', englishPartSpeech:[1,2],
    englishChinese:'接近；着手处理；方法，途径', englishLevel:3},
];
// FREEWING_LIBRARY_PAGED=1 includes the demo and fills two pages of 40 + 14.
// Exactly 41 words at level 0 exercise an edit that shifts the final word onto page one.
const pagedLibrary = process.env.FREEWING_LIBRARY_PAGED === '1';
const pageWords = [
  ['harbour','港口，港湾',2],
  ['navigate','导航；确定方向',1],
  ['scenic','风景优美的',3],
  ['itinerary','行程安排',2],
  ['depart','出发，离开',1],
  ['delay','延误，耽搁',2],
  ['nearby','在附近',4],
  ['accommodation','住处，住宿',2],
  ['reserve','预订；保留',1],
  ['flexible','灵活的，可变通的',3],
  ['estimate','估算，估计',1],
  ['budget','预算',2],
  ['affordable','负担得起的',3],
  ['receipt','收据，发票',2],
  ['exchange','交换；兑换',1],
  ['frequently','频繁地，经常',4],
  ['destination','目的地',2],
  ['explore','探索，探访',1],
  ['remote','偏远的，遥远的',3],
  ['landscape','风景，景观',2],
  ['observe','观察；遵守',1],
  ['wildlife','野生动植物',2],
  ['protect','保护，防护',1],
  ['fragile','易碎的；脆弱的',3],
  ['habitat','栖息地',2],
  ['conservation','自然环境保护',2],
  ['biodiversity','生物多样性',2],
  ['restore','恢复，修复',1],
  ['coastal','沿海的',3],
  ['wetland','湿地',2],
  ['migrate','迁徙，迁移',1],
  ['seasonal','季节性的',3],
  ['shelter','庇护所，避难处',2],
  ['survive','生存，幸存',1],
  ['adapt','适应；改编',1],
  ['gradual','逐渐的，渐进的',3],
  ['recover','恢复，康复',1],
  ['eventually','最终，终于',4],
  ['flourish','茁壮成长，繁荣',1],
  ['ecosystem','生态系统',2],
];
const seedWords = pagedLibrary
  ? demoWords.concat(pageWords.map(([englishWord, englishChinese, part], i) =>
      ({englishWord, englishChinese, englishPartSpeech:[part], englishLevel:i < 37 ? 0 : i - 36})))
  : process.env.FREEWING_LIBRARY_DEMO === '1' ? demoWords : words;
const library = seedWords.map((item, i) => {
  const created = new Date(Date.now() - (i+1)*86400000).toISOString();
  return {id:i+1, englishType:0, englishCreateTime:created, englishUpdateTime:created, ...item};
});
let nextWordId = library.length + 1;
const wordStrings = ['englishWord','englishPhonetic','englishChinese','englishNote','englishReference','englishImg'];
const wordFields = [...wordStrings,'englishType','englishLevel','englishPartSpeech'];

function libraryRequest(action, input, send) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      wordStrings.some(key => key in input && typeof input[key] !== 'string') ||
      ('englishType' in input && !Number.isInteger(input.englishType)) ||
      ('englishPartSpeech' in input && (!Array.isArray(input.englishPartSpeech) || !input.englishPartSpeech.every(Number.isInteger)))) {
    return send(400, null, '词条字段无效');
  }
  if (action === 'filterWordList') {
    const {page, pageSize, startTime, endTime, englishType, englishLevel} = input;
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(pageSize) || pageSize < 1 || pageSize > 500) {
      return send(400, null, '分页参数无效');
    }
    const filters = ['englishWord','englishChinese','englishPhonetic'].filter(key => input[key]);
    const matches = library.filter(word =>
      (englishType == null || word.englishType === englishType) &&
      (englishLevel == null || word.englishLevel === englishLevel) &&
      (!startTime || !endTime || (Date.parse(startTime) <= Date.parse(word.englishCreateTime) &&
        Date.parse(word.englishCreateTime) <= Date.parse(endTime))) &&
      filters.every(key => (word[key] ?? '').toLowerCase().includes(input[key].toLowerCase())));
    return send(200, {list:matches.slice((page-1)*pageSize, page*pageSize), total:matches.length,
      totalPages:Math.ceil(matches.length/pageSize), page, pageSize});
  }
  const {id, englishLevel} = input;
  const index = library.findIndex(word => word.id === id);
  if (action !== 'existEnglishWord' && action !== 'addEnglishWord' && index < 0) {
    return send(403, null, '单词不存在或无权限修改');
  }
  if (action === 'delEnglishWord') {
    library.splice(index, 1);
    return send(200, true);
  }
  if ((action === 'updateEnglishWordLevel' || englishLevel !== undefined) && ![0,1,2,3].includes(englishLevel)) {
    return send(400, null, '掌握程度无效');
  }
  const now = new Date().toISOString();
  if (action === 'updateEnglishWordLevel') {
    Object.assign(library[index], {englishLevel, englishUpdateTime:now});
    return send(200, true);
  }
  const englishWord = input.englishWord?.trim();
  if (!englishWord) return send(400, null, '请填写英文词条');
  const duplicate = library.some(word => (action !== 'updateEnglishWord' || word.id !== id)
    && word.englishWord.toLowerCase() === englishWord.toLowerCase());
  if (action === 'existEnglishWord') return send(200, duplicate);
  if (duplicate) return send(400, null, '单词或短语已经存在');
  const data = {englishUpdateTime:now};
  for (const key of wordFields) if (key in input) data[key] = input[key];
  data.englishWord = englishWord;
  if (action === 'addEnglishWord') {
    library.unshift({id:nextWordId++, englishCreateTime:now, englishType:0, englishLevel:0, ...data});
  } else {
    Object.assign(library[index], data);
  }
  return send(200, true);
}

// Historical word counts and the home summary use the same three local sessions.
const reviewWords = [...words,...[
  ['journey','旅程'],['luggage','行李'],['platform','站台'],['ticket','车票'],['arrival','到达'],
  ['compass','指南针'],['guide','向导'],['coast','海岸'],['trail','小径'],
].map(([englishWord,englishChinese],i) => ({id:i+3,englishWord,englishChinese}))];
const history = [[42,0,2,2],[41,1,11,9],[40,0,11,9]].map(([sessionId,direction,wordCount,correctCount],i) =>
  ({sessionId,direction,wordCount,correctCount,createTime:new Date(Date.now()-i*86400000).toISOString()}));
const article = {id:9,taskId:9,status:'succeeded',sourceType:'custom',words:['wander'],articleExerciseId:99,article:'A quiet morning\n\nMaya walks beside the river every morning.',questions:[{id:'q1',stem:'Where does Maya walk?',options:['By the river','In a forest'],questionType:'detail'}]};
const articleResult={id:55,attemptId:55,taskId:9,articleExerciseId:99,score:100,correctCount:1,wrongCount:0,weakWords:[],nextSuggestions:[],results:[{questionId:'q1',correct:true,correctIndex:0,userSelectedIndex:0,explanation:'The article says she walks beside the river.'}]};
// A synthetic 300ms audio clip tests decoding, playback and the final media
// event without charging a TTS account or shipping any external recordings.
const clip = Buffer.alloc(44 + 4800);
clip.write('RIFF'); clip.writeUInt32LE(clip.length - 8, 4); clip.write('WAVEfmt ', 8);
clip.writeUInt32LE(16, 16); clip.writeUInt16LE(1, 20); clip.writeUInt16LE(1, 22);
clip.writeUInt32LE(8000, 24); clip.writeUInt32LE(16000, 28);
clip.writeUInt16LE(2, 32); clip.writeUInt16LE(16, 34);
clip.write('data', 36); clip.writeUInt32LE(clip.length - 44, 40);
for (let i = 0; i < 2400; i++) clip.writeInt16LE(Math.round(500 * Math.sin(i * Math.PI / 10)), 44 + 2 * i);

const material = {
  id: 'example', title: 'Meeting time', status: 'ready', source: '本地示例',
  requestedParts: [1], completedParts: 1, sections: [{
    part: 1, title: 'Meeting time', audioCount: 1, groups: [{
      kind: 'completion', title: 'Meeting form', instruction: 'ONE WORD ONLY',
      questions: [{ id: 1, prompt: 'Day', before: 'Day:' }],
    }],
  }],
};
// A mixed Part 2 with a letter map, a numbered plan and an ordinary text question.
const nodes = Array.from({length:12}, (_,i) => ({
  id:String.fromCharCode(65+i), x:15+(i%4)*23, y:18+Math.floor(i/4)*28
}));
const route = [0,1,2,3,7,11,10,9,8,4,5,6,2];
const park = {
  nodes,
  landmarks: [
    {label:'Entrance', x:15, y:94}, {label:'North', x:92, y:5},
    ...['Fountain','Clock','Noticeboard'].map((label,i) => ({label, x:5, y:18+i*28})),
    ...['Bell tower','Flagpole','Statue','Oak tree'].map((label,i) => ({label, x:15+i*23, y:7})),
  ],
  paths: [
    {from:{x:15,y:94},to:{x:15,y:74}},
    ...route.slice(1).map((i,k) => {
      const {x,y} = nodes[route[k]];
      return {from:{x,y},to:{x:nodes[i].x,y:nodes[i].y}};
    })
  ]
};
const mapMaterial = {
  id:'park', title:'Riverside Park', status:'ready', source:'本地示例', kind:'mixed',
  requestedParts:[2], completedParts:1, sections:[{
    part:2, title:'Riverside Park', audioCount:1, groups:[{
      kind:'map', title:'Park facilities',
      instruction:'Label the map below. Choose the correct letter, A–L, for each place.', map:park,
      options:nodes.map(({id}) => ({id,text:id})),
      questions:['Visitor centre','Bird hide','Play area','Picnic tables','Wildlife garden','Bike hire','Gift shop']
        .map((prompt,i) => ({id:i+11,prompt})),
    },{
      kind:'map', title:'Visitor centre', instruction:'Write ONE WORD ONLY.',
      map:{nodes:[{id:'18',x:20,y:30},{id:'19',x:80,y:30}],
        landmarks:[{label:'Entrance',x:50,y:87},{label:'North',x:90,y:8}],
        paths:[{from:{x:50,y:87},to:{x:50,y:30}},{from:{x:20,y:30},to:{x:80,y:30}}]},
      questions:[{id:18,prompt:'Room on the left'},{id:19,prompt:'Room on the right'}],
    },{kind:'short',title:'Opening hours',instruction:'ONE WORD ONLY',
       questions:[{id:20,prompt:'Which day is the park closed?'}]}],
  }],
};
function mapResult(answers) {
  const items = ['A','I','B','E','D','C','F','cafe','shop','Tuesday'].map((key,index) => {
    const id = index+11, answer = answers[id] || '';
    return {id,answer,accepted:[key],correct:answer===key,reason:answer===key?'正确':'答案不符',
            evidence:id===16?'Bike hire is just south of the statue.':'',explanation:''};
  });
  return {score:items.filter(row=>row.correct).length,total:items.length,items,sections:[{part:2,transcript:'Park tour.'}]};
}

const listening = {
  id: 'example', revision: 0, material, mode: 'training', status: 'ready',
  answers: {}, flags: [], played: 0, interrupted: false, assists: { replays: 0, slow: false }, result: null,
};
const counters = { authenticatedChecks: 0, uploads: 0, wordAudio: 0 };
// Isolated UI tests only. The default scene stays empty for the account walkthrough.
let inbox = [];
let inboxScene = "empty";
function setInbox(scene) {
  inboxScene = scene;
  const notice = (id, days, hour, minute, category, title, body, read = false, priority = "normal") => {
    const date = new Date();
    date.setDate(date.getDate() - days);
    date.setHours(hour, minute, 0, 0);
    return {id, category, title, body, priority, publishedAt: date.toISOString(), readAt: read ? date.toISOString() : null};
  };
  if (scene === "many") {
    inbox = Array.from({ length: 47 }, (_, index) =>
      notice(47 - index, index, 12, 30, "ielts_daily", "今日雅思表达", `第 ${index + 1} 条练习内容`));
    return;
  }
  inbox = scene === "empty" ? [] : [
    notice(51, 0, 12, 30, "ielts_daily", "今日雅思表达", "at an early stage  在早期阶段\n\nScientists believe that the cores of small planets solidify soon after forming.\n\n这里的 soon after forming 强调形成后不久，和 at an early stage 表达的时间关系相近。"),
    notice(50, 0, 8, 15, "exam_vocabulary", "近考高频词汇", "slope 不只表示山坡。看看 hillslope、upslope 和 downslope 在句子里怎么用。"),
    notice(49, 1, 19, 42, "recent_event", "近期事件英语表达", "一座城市怎样为自行车留出更多空间？今天学交通出行相关的三个短语。", true),
    notice(48, 1, 10, 0, "announcement", "听力地图题有新变化", "现在可以一边看地图，一边切换题号。点「大图看题」还能放大查看路线。", true),
    notice(47, 2, 12, 30, "ielts_daily", "今日雅思表达", "in contrast to 用来引出对比，后面可以接名词或动名词。", true),
    notice(46, 4, 8, 0, "system", "周末维护时间调整", "本周日凌晨 02:00 至 02:30 将进行例行维护。", true, "important"),
    notice(45, 6, 14, 30, "custom", "阅读练习里的判断题，怎样区分 FALSE 和 NOT GIVEN？", "先找原文是否明确提到了题目中的关系。\n\n" + "如果题目与原文矛盾，选 FALSE。如果原文没有说明这层关系，选 NOT GIVEN。\n\n".repeat(8)),
  ];
}
const inboxCount = () => inbox.filter(entry => !entry.readAt).length;

let journal, journalRequests = 0, proofScene, bodyChecks = 0;
const proofExample = 'Yesterday I go home. We stoped,too.\n\nYesterday I go home. We returned back late.';
const plainDocument = text => ({type:'doc', content:text.split('\n').map(line => line
  ? {type:'paragraph',content:[{type:'text',text:line}]} : {type:'paragraph'})});

function resetJournal(readOnly, leadingWord = false, proof) {
  journalRequests = 0;
  proofScene = proof;
  bodyChecks = 0;
  const body = proof ? proofExample : leadingWord ? '曲折 roads.' : 'We followed a 曲折 road. We arrived at noon.';
  journal = {version: 1, exists: true, title: 'Day by the lake', body, format: plainDocument(body)};
  if (readOnly) journal.format.content[0].content[0].marks = [{type:'strong'}];
}

const server = http.createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const pathname = new URL(request.url, 'http://localhost').pathname;
  console.log(request.method, pathname);
  const authenticated = (request.headers.cookie ?? '').split(';').some(part => part.trim() === 'token=fixture-session');
  const send = (status, data, message = 'ok') => {
    response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    response.end(JSON.stringify({ code: status === 401 ? 4001 : status, data, message }));
  };
  if (pathname === '/__test/inbox' && request.method === 'POST') {
    setInbox(new URL(request.url, 'http://localhost').searchParams.get('scene'));
    return send(200, {});
  }
  if (pathname === '/__test/journal') {
    const params = new URL(request.url,'http://localhost').searchParams;
    if (request.method === 'POST') resetJournal(params.has('readonly'), params.has('leadingWord'), params.get('proof'));
    return send(200,{requests:journalRequests,version:journal?.version,bodyChecks});
  }
  if (pathname === '/__test/status') return send(200, counters);
  if (pathname === '/api/user/captcha') {
    return send(200, {captchaId: 'local-challenge', imageDataUrl: 'data:image/png;base64,' + captchaPNG, expiresIn: 300});
  }
  if (pathname === '/api/user/login') {
    let input;
    try { input = JSON.parse(body.toString()); } catch { return send(400, null, 'invalid json'); }
    if (input.username !== user.username || input.password !== 'fixture-only') return send(401, null, 'invalid credentials');
    if (input.captchaId !== 'local-challenge' || input.captchaCode !== 'ABCDE') return send(400, null, 'invalid challenge');
    response.setHeader('Set-Cookie', 'token=fixture-session; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800');
    return send(200, { user });
  }
  if (pathname === '/api/user/logout') {
    response.setHeader('Set-Cookie', 'token=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
    return send(200, null);
  }
  if (!authenticated) return send(401, null, '未登录，请先登录');
  if (pathname.startsWith('/api/writing/journal/')) {
    if (request.headers['x-requested-with'] !== 'journal/' + user.id) return send(401, null);
    if (pathname === '/api/writing/journal/suggestions') {
      journalRequests++;
      const input = JSON.parse(body);
      if (request.method !== 'POST' || Object.keys(input).sort().join() !== 'end,sentence,start' ||
          input.sentence !== 'We followed a 曲折 road.' || input.start !== 14 || input.end !== 16) return send(400, null);
      return send(200,{suggestions:[{word:'winding',meaning:'蜿蜒的',reason:'形容道路弯弯曲曲。'}]});
    }
    if (pathname === '/api/writing/journal/proofread') {
      journalRequests++;
      const input = JSON.parse(body);
      const whole = input.scope === 'body';
      if (!proofScene || request.method !== 'POST' || request.headers['cache-control'] !== 'no-store' ||
          Object.keys(input).sort().join() !== 'scope,text' || (!whole && input.scope !== 'sentence') ||
          input.text !== (whole ? proofExample : 'Yesterday I go home.')) return send(400, null);
      if (whole) bodyChecks++;
      if (proofScene === 'failure' && journalRequests === 1) return send(503, null);
      if (proofScene === 'failure') return send(200, {partial:false,issues:[]});
      if (proofScene === 'late') await new Promise(resolve => setTimeout(resolve, 3000));
      if (proofScene === 'expired') return send(401, null);
      const issue = (original, replacement, kind, reason) => {
        const start = input.text.lastIndexOf(original);
        return {start, end:start + original.length, original, replacement, kind, reason};
      };
      const issues = [issue('go','went','grammar','Yesterday 表示昨天，go 的过去式是 went。')];
      if (whole) issues.push(
        issue('stoped','stopped','spelling','stop 变过去式时需要双写 p。'),
        issue(',',', ','format','英文逗号后要加一个空格。'),
        issue('returned back','returned','style','return 已有返回的意思。')
      );
      return send(200, {partial:whole,issues});
    }
    const date = pathname.split('/').at(-1);
    if (!journal) resetJournal(false);
    if (request.method === 'PUT') {
      const input = JSON.parse(body);
      if (input.version !== journal.version) return send(409,null);
      if (proofScene === 'conflict') return send(409,null);
      if (input.title !== journal.title || !isDeepStrictEqual(input.format, plainDocument(input.body))) return send(400,null);
      journal = {...input,version: input.version + 1,exists:true};
    }
    return send(200,{date,...journal});
  }
  if (pathname === '/api/user/getCurrentUser') {
    counters.authenticatedChecks++;
    return send(200, user);
  }
  if (pathname === '/api/ai-learning/history') return send(200,{sessions:[],reviewWordIds:[]});
  if (pathname === '/api/ai-learning/sessions') {
    const input = JSON.parse(body.toString());
    if (!input.wordIds?.includes(1) || !input.requestUid) return send(400,null,'Missing word or requestUid');
    const scene = {id:'s' + (scenes.size + 1), status:'review', words:[{id:1,word:'serendipity',meaning:'意外的美好',validation:{status:'valid'}}],questions:[]};
    scenes.set(scene.id, scene);
    return send(200,scene);
  }
  if (pathname.startsWith('/api/ai-learning/sessions/')) {
    const scene = scenes.get(pathname.split('/')[4]);
    if (!scene) return send(404, null, 'Unknown session');
    const input = body.length ? JSON.parse(body.toString()) : {};
    const q = scene.questions[0];
    if (!q && pathname.includes('/questions/')) return send(400, null, 'Not ready');
    if (pathname.endsWith('/ready')) {
      scene.status = 'listening';
      scene.questions = [{id:'q1',wordId:1,gap:'A case of ____.',status:'ready',played:0}];
    } else if (pathname.endsWith('/audio')) {
      response.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' });
      return response.end(clip);
    } else if (pathname.endsWith('/event') && input.type === 'played') q.played++;
    else if (pathname.endsWith('/submit')) {
      if (!q.played || input.answer !== 'serendipity') return send(400,null,'Missing answer or playback');
      scene.status = 'completed';
      q.status = 'submitted';
      q.feedback = {correct:true,answer:input.answer,userAnswer:input.answer,transcript:'A case of serendipity.',explanation:'这是一个意外的巧合。'};
    }
    return send(200,scene);
  }
  if (pathname === '/api/english/findWordList') return send(404, null, 'Cannot GET /english/findWordList');
  const wordAction = pathname.match(/^\/api\/english\/(filterWordList|existEnglishWord|addEnglishWord|updateEnglishWord|updateEnglishWordLevel|delEnglishWord)$/);
  if (wordAction) {
    if (request.method !== 'POST') return send(405, null, 'POST required');
    let input;
    try { input = JSON.parse(body.toString()); } catch { return send(400, null, 'invalid json'); }
    return libraryRequest(wordAction[1], input, send);
  }
  if (pathname === '/api/context-lab/history') return send(200,{list:[article],total:1,page:1,pageSize:12});
  if (pathname === '/api/context-lab/detail') return send(200,article);
  if (pathname === '/api/context-lab/attempt-detail') return send(200,articleResult);
  if (pathname === '/api/context-lab/attempt-history') return send(200,{list:[articleResult],total:1,page:1,pageSize:20});
  if (pathname === '/api/context-lab/submit') {
    const input=JSON.parse(body.toString());
    if(input.sessionId!==99||input.answers?.[0]?.selectedIndex!==0) return send(400,null,'Wrong article submission');
    return send(200,articleResult);
  }
  if (pathname === '/api/recite/start') return send(200, {questions: words.map(w => ({wordId: w.id, question: w.englishChinese, direction: 0})), direction: 0, totalCount: 2});
  if (pathname === '/api/recite/submit') {
    const input = JSON.parse(body.toString());
    if (input.direction !== 0 || words.some((word,i) => input.answers?.[i]?.userAnswer !== word.englishWord || input.answers[i].wordId !== word.id)) {
      return send(400, null, 'Missing dictation answers');
    }
    return send(200, {sessionId: 42, direction: 0, statistics: {totalCount: 2, correctCount: 2, errorCount: 0, accuracy: 100}, results: words.map(w => ({wordId: w.id, englishWord: w.englishWord, correctAnswer: w.englishWord, userAnswer: w.englishWord, isCorrect: true}))});
  }
  if (pathname === '/api/recite/stats') {
    const totalCount = history.reduce((n, row) => n + row.wordCount, 0);
    const correctCount = history.reduce((n, row) => n + row.correctCount, 0);
    return send(200, {statistics: {totalCount, correctCount, errorCount: totalCount-correctCount,
      accuracy: Math.round(100*correctCount/totalCount)}, directionStats: {}});
  }
  if (pathname === '/api/recite/history') {
    const {direction} = JSON.parse(body.toString());
    const list = history.filter(row => direction == null || direction === row.direction);
    return send(200, {list, total: list.length, totalPages: list.length ? 1 : 0, page: 1, pageSize: 20});
  }
  if (pathname === '/api/recite/session-result') {
    const {sessionId} = JSON.parse(body.toString());
    const entry = history.find(row => row.sessionId === sessionId);
    if (!entry) return send(404,null,'Unknown dictation');
    const {wordCount,correctCount,direction} = entry;
    const results = reviewWords.slice(0,wordCount).map((word,i) => {
      const correctAnswer = direction === 0 ? word.englishWord : word.englishChinese;
      return {wordId:word.id,...word,correctAnswer,isCorrect:i<correctCount,userAnswer:i<correctCount ? correctAnswer : ''};
    });
    return send(200,{sessionId,direction,results,statistics:{totalCount:wordCount,correctCount,
      errorCount:wordCount-correctCount,accuracy:Math.round(100*correctCount/wordCount)}});
  }
  if (pathname === '/api/notifications/unread-count') return send(200, { count: inboxCount() });
  if (pathname === '/api/notifications') {
    if (inboxScene === 'offline') {
      inboxScene = 'populated';
      return send(503, null, '暂时无法获取消息');
    }
    const cursor = new URL(request.url, 'http://localhost').searchParams.get('cursor');
    if (inboxScene === 'many') {
      const start = cursor === '380' ? 20 : cursor === '360' ? 40 : 0;
      return send(200, { list: inbox.slice(start, start + 20),
        nextCursor: start === 0 ? '380' : start === 20 ? '360' : null });
    }
    if (cursor === '805') return send(200, {list: [], nextCursor: '790'});
    if (cursor === '790') return send(200, {list: inbox.slice(6), nextCursor: null});
    return send(200, { list: inbox.slice(0, 6), nextCursor: inbox.length > 6 ? '805' : null });
  }
  if (request.method === 'POST' && pathname === '/api/notifications/read-all') {
    if (inboxScene === 'allError') {
      inboxScene = 'populated';
      return send(503, null, '全部已读失败');
    }
    for (const item of inbox) item.readAt ??= new Date().toISOString();
    return send(200, {unreadCount: inboxCount()});
  }
  const mark = pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
  if (mark && request.method === 'POST') {
    const item = inbox.find(entry => entry.id === Number(mark[1]));
    if (!item) return send(404, null, '消息不存在');
    if (inboxScene === 'readError') {
      inboxScene = 'populated';
      return send(503, null, '标记已读失败');
    }
    item.readAt ??= new Date().toISOString();
    return send(200, {id: item.id, read: true, unreadCount: inboxCount()});
  }
  if (pathname === '/api/speech/word') {
    const {wordId, text} = JSON.parse(body.toString() || '{}');
    const entry = library.find(word => word.id === wordId || word.englishWord === text);
    if (request.method !== 'POST' || !entry) {
      return send(400, null, 'Unexpected word audio request');
    }
    counters.wordAudio++;
    if (pagedLibrary && entry.id === 1) {
      await new Promise(resolve => setTimeout(resolve, 1600));
      if (response.destroyed) return;
    }
    response.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' });
    return response.end(clip);
  }
  if (pathname === '/api/ielts-listening/materials') return send(200, [material, mapMaterial,
    inboxScene === 'pending'
      ? {id:'active',title:'Campus tour',owner:true,status:'preparing',requestedParts:[2],reviewedParts:1,completedParts:0,canResume:false,sections:[], audioProgress: {completed:3,total:8}}
      : {id:'draft',title:'Campus tour',owner:true,status:'draft',requestedParts:[2],reviewedParts:1,completedParts:0,canResume:true,sections:[]}
  ]);
  if (pathname === '/api/ielts-listening/attempts') {
    if (request.method === 'GET') return send(200,[]);
    const isMap = JSON.parse(body.toString()).materialId === mapMaterial.id;
    Object.assign(listening,{id:isMap ? 'park':'example',material:isMap ? mapMaterial:material,revision:0,status:'ready',answers:{},played:0,result:null});
    return send(200,listening);
  }
  if (pathname === `/api/ielts-listening/attempts/${listening.id}/audio/0`) {
    response.writeHead(200, { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' });
    return response.end(clip);
  }
  if (pathname === `/api/ielts-listening/attempts/${listening.id}`) {
    if (request.method === 'GET') return send(200, listening);
    const input = JSON.parse(body.toString());
    if (input.event === 'start') listening.status = 'playing';
    if (input.event === 'segment-ended') { listening.played = 1; listening.status = 'checking'; }
    if (input.answers) listening.answers = input.answers;
    if (input.event === 'submit') {
      const isMap = listening.material.id === mapMaterial.id;
      if (!listening.played || (isMap ? input.answers?.[16] !== 'B' : input.answers?.[1]?.toLowerCase() !== 'monday')) return send(400, null, 'Audio or answer missing');
      listening.status = 'submitted';
      listening.result = isMap ? mapResult(input.answers) : {
        score: 1, total: 1,
        items: [{id: 1, answer: 'Monday', accepted: ['Monday'], correct: true, reason: '正确', evidence: 'On Monday.', explanation: '示例答案为星期一。'}],
        sections: [{part: 1, title: 'Meeting time', transcript: 'On Monday.'}],
      };
    }
    listening.revision++;
    return send(200, listening);
  }
  if (pathname === '/api/ielts-listening/attempts/fixture/audio/0') {
    response.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' });
    response.end(Buffer.from([0x49, 0x44, 0x33, 0x00, 0xff, 0x80]));
    return;
  }
  if (pathname === '/api/upload/file') {
    const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(request.headers['content-type'] ?? '');
    const boundary = match?.[1] ?? match?.[2];
    if (!boundary || !body.includes(`--${boundary}`) || !body.includes('fixture-image')) {
      return send(400, null, 'multipart boundary or bytes lost');
    }
    counters.uploads++;
    return send(200, '/api/upload/fixture.png');
  }
  return send(200, { list: [], total: 0 });
});

server.listen(48197, '127.0.0.1', () => console.log('iOS fixture listening on http://localhost:48197'));
