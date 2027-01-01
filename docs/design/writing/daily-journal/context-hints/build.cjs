const fs = require('node:fs'), path = require('node:path');
const app = path.resolve(__dirname,'../../../../../apps/english-world');
const req = require('node:module').createRequire(path.join(app,'package.json'));
const read = p=>fs.readFileSync(p,'utf8');
const esbuild = require('node:module').createRequire(req.resolve('vite/package.json'))('esbuild');
const brand = 'data:image/png;base64,'+fs.readFileSync(path.join(app,'public/brand/freewing-favicon.png')).toString('base64');
const result=esbuild.buildSync({
 absWorkingDir:__dirname,entryPoints:['hints.js'],bundle:true,write:false,metafile:true,
 minify:true,target:['safari16','chrome112'],nodePaths:[path.join(app,'node_modules')],
 define:{'process.env.NODE_ENV':'"production"'}
});
const licenses=new Map();
for(const file of Object.keys(result.metafile.inputs)){
 if(!file.includes('node_modules/'))continue;
 let p=path.dirname(path.resolve(__dirname,file));
 while(p!==path.dirname(p)&&!fs.existsSync(path.join(p,'LICENSE')))p=path.dirname(p);
 if(p===path.dirname(p))throw Error(file);
 licenses.set(path.basename(p),read(path.join(p,'LICENSE')));
}
const css=read(path.join(app,'node_modules/prosemirror-view/style/prosemirror.css'))+read('hints.css');
const html=read('template.html').replaceAll('@brand',brand).replace('@style',()=>css).replace('@script',()=>result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'));
fs.writeFileSync('index.html',html+'\n<!--\n'+[...licenses].map(([k,l])=>k+'\n'+l).join('\n').replaceAll('--','- -')+'\n-->');
