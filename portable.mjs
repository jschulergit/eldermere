// Run with node portable.mjs. Only Node built-ins are used at build time.
// The resulting file opens directly in a modern browser, including via file:.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const work=path.dirname(fileURLToPath(import.meta.url)),root=work;
if(process.argv.slice(2).some(arg=>arg!=='--test'))throw Error('Only --test is supported');
const target=path.join(work,process.argv.includes('--test')?'Eldermere.test.html':'Eldermere.html');
const read=name=>fs.readFileSync(path.join(root,name),'utf8').replace(/^\uFEFF/,'');
function files(dir){
  return fs.readdirSync(path.join(root,dir),{withFileTypes:true}).flatMap(entry=>{
    const key=dir+'/'+entry.name;
    return entry.isDirectory()?files(key):[key];
  });
}
const assets=[...files('assets'),...files('assets-ktx')].sort();
const app=fs.readdirSync(root).filter(f=>f.endsWith('.js')).sort();
const lib=files('lib').filter(f=>f.endsWith('.js')).sort();
const docs=['Guide.md','Showcase.md','lib/LICENSE','tools/README.md','assets-ktx/basis/LICENSE.txt'];
if(fs.existsSync(path.join(root,'Renderer.md')))docs.push('Renderer.md');
const notes=docs.map(d=>'<script type="text/plain" data-file="'+d+'">\n'+read(d).replace(/<\/script/gi,'<\\/script')+'\n</script>').join('\n');
const js={};
for(const name of [...app,...lib]){
  const dir=path.posix.dirname(name);
  // Preserve ES modules and named exports. Blob modules cannot resolve relative
  // paths, so refer to all siblings by their entries in the in-memory map.
  const code=read(name)
    .replace(/(\bfrom\s*|\bimport\s*(?:\(\s*)?)(['"])\.\/([a-zA-Z0-9._/-]+\.js)\2/g,(_,prefix,quote,sibling)=>
      prefix+JSON.stringify('elder/'+path.posix.join(dir,sibling)))
    .replace(/new URL\(\s*'\.\/assets\/(masonry|priory)\/'\s*\+\s*(\w+)\s*\+\s*'(\.\w+)'\s*,\s*import\.meta\.url\s*\)\.href/g,
      (_,folder,key,ext)=>"globalThis.elderAsset('assets/"+folder+"/'+"+key+"+'"+ext+"')")
    .replace(/const base = new URL\('\.\/assets\/arbor\/', import\.meta\.url\);\s*const asset = path => new URL\(path, base\)\.href;/,
      "const asset = path => globalThis.elderAsset('assets/arbor/'+path);")
    .replace(/(fetch|loadAsync)\(\s*'assets\/'\s*\+\s*(\w+)\s*\)/g,
      (_,fn,arg)=>fn+"(globalThis.elderAsset('assets/'+"+arg+"))");
  if(!name.startsWith('lib/')&&/import\.meta\.url|(?:\bfrom|\bimport\s*\(?)\s*['"]\.\//.test(code))throw Error('Unmapped relative URL in '+name);
  js['elder/'+name]=code;
}
const html=read('index.html')
  .replace(/<link rel="stylesheet" href="\.\/style\.css"\s*\/?\s*>/,()=>'<style>\n'+read('style.css')+'\n</style>')
  .replace(/<script type="importmap">.*?<\/script>/s,'')
  .replace('src="./assets/chart.jpg"','data-embedded="assets/chart.jpg"');
const parts=html.split('<script type="module" src="./main.js"></script>');
if(parts.length!==2||!parts[0].includes('data-embedded="assets/chart.jpg"'))throw Error('Viewer entry or map changed.');
const types={'.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.bin':'application/octet-stream',
  '.ktx2':'image/ktx2','.wasm':'application/wasm','.txt':'text/plain;charset=utf-8'};
const file=fs.openSync(target,'w');
const write=text=>fs.writeFileSync(file,text);
try{
  write(parts[0]+'\n'+notes+'\n');
  write('<script id="sources" type="application/json">'+JSON.stringify(js).replace(/</g,'\\u003c')+'</script>\n');
  for(const name of assets){
    const type=types[path.extname(name)];
    if(!type)throw Error('Unknown asset type '+name);
    const bytes=fs.readFileSync(path.join(root,name));
    write('<script type="application/octet-stream" data-path="'+name+'" data-mime="'+type+'">'+bytes.toString('base64')+'</script>\n');
  }
  write(`<script>
// Reconstruct only application-owned resources in this document. No network
// APIs are overridden. All URLs below point to in-memory blobs.
(()=>{
  function decode(text){
    if(Uint8Array.fromBase64)return Uint8Array.fromBase64(text);
    const raw=atob(text), result=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)result[i]=raw.charCodeAt(i);
    return result;
  }
  // Leave unused fallbacks encoded. Keep one URL per requested asset, and
  // drop its original script node so its base64 text can be reclaimed.
  const resources=new Map();
  for(const tag of document.querySelectorAll('script[data-path]')){
    resources.set(tag.dataset.path,tag);
  }
  globalThis.elderAsset=path=>{
    const item=resources.get(path);
    if(!item)throw Error('Missing packed asset '+path);
    if(typeof item==='string')return item;
    const url=URL.createObjectURL(new Blob([decode(item.textContent)],{type:item.dataset.mime}));
    resources.set(path,url);
    item.remove();
    return url;
  };
  for(const image of document.querySelectorAll('img[data-embedded]'))image.src=elderAsset(image.dataset.embedded);
  const sourceTag=document.getElementById('sources');
  const imports={};
  for(const [key,source] of Object.entries(JSON.parse(sourceTag.textContent))){
    imports[key]=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  }
  sourceTag.remove();
  imports.three=imports['elder/lib/three.module.min.js'];
  const map=document.createElement('script');
  map.type='importmap';map.textContent=JSON.stringify({imports});document.head.append(map);
  const start=document.createElement('script');
  start.type='module';start.textContent='import "elder/main.js";';document.body.append(start);
})();
</script>`);
  write(parts[1]);
}finally{fs.closeSync(file)}
console.log({file:path.basename(target),modules:Object.keys(js).length,assets:assets.length,bytes:fs.statSync(target).size});
