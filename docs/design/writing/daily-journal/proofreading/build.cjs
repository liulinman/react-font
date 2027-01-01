const fs=require('node:fs'), path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const icon=fs.readFileSync(path.resolve(__dirname,'../../../../../apps/english-world/public/brand/freewing-favicon.png')).toString('base64');
fs.writeFileSync(path.join(__dirname,'index.html'),read('template.html').replaceAll('@brand','data:image/png;base64,'+icon).replace('@style',()=>read('style.css')).replace('@code',()=>read('demo.js')));
