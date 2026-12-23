// Run with node portable.mjs. Only Node built-ins are used at build time.
// The resulting file opens directly in a modern browser, including via file:.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const work=path.dirname(fileURLToPath(import.meta.url)),root=work;
const target=path.join(work,'Eldermere.html');
const read=name=>fs.readFileSync(path.join(root,name),'utf8').replace(/^\uFEFF/,'');
function files(dir){
  return fs.readdirSync(path.join(root,dir),{withFileTypes:true}).flatMap(entry=>{
    const key=dir+'/'+entry.name;
    return entry.isDirectory()?files(key):[key];
  });
}
const assets=files('assets').sort();
const app=fs.readdirSync(root).filter(f=>f.endsWith('.js')).sort();
const lib=files('lib').filter(f=>f.endsWith('.js')).sort();
const docs=['Guide.md','lib/LICENSE'].map(d=>'<script type="text/plain" data-file="'+d+'">\n'+read(d).replace(/<\/script/gi,'<\\/script')+'\n</script>').join('\n');
const js={};
for(const name of [...app,...lib]){
  const dir=path.posix.dirname(name);
  // Preserve ES modules and named exports. Blob modules cannot resolve relative
  // paths, so refer to all siblings by their entries in the in-memory map.
  const code=read(name)
    .replace(/\bfrom\s*(['"])\.\/([a-zA-Z0-9._/-]+\.js)\1/g,(_,quote,sibling)=>
      'from '+JSON.stringify('elder/'+path.posix.join(dir,sibling)))
    .replace(/new URL\(\s*'\.\/assets\/(masonry|priory)\/'\s*\+\s*(\w+)\s*\+\s*'(\.\w+)'\s*,\s*import\.meta\.url\s*\)\.href/g,
      (_,folder,key,ext)=>"globalThis.elderAsset('assets/"+folder+"/'+"+key+"+'"+ext+"')")
    .replace(/const base = new URL\('\.\/assets\/arbor\/', import\.meta\.url\);\s*const asset = path => new URL\(path, base\)\.href;/,
      "const asset = path => globalThis.elderAsset('assets/arbor/'+path);")
    .replace(/(fetch|loadAsync)\(\s*'assets\/'\s*\+\s*(\w+)\s*\)/g,
      (_,fn,arg)=>fn+"(globalThis.elderAsset('assets/'+"+arg+"))");
  if(!name.startsWith('lib/')&&/import\.meta\.url|\bfrom\s*['"]\.\//.test(code))throw Error('Unmapped relative URL in '+name);
  js['elder/'+name]=code;
}
const html=read('index.html')
  .replace(/<link rel="stylesheet" href="\.\/style\.css"\s*\/?\s*>/,()=>'<style>\n'+read('style.css')+'\n</style>')
  .replace(/<script type="importmap">.*?<\/script>/s,'')
  .replace('src="./assets/chart.jpg"','data-embedded="assets/chart.jpg"');
const parts=html.split('<script type="module" src="./main.js"></script>');
if(parts.length!==2||!parts[0].includes('data-embedded="assets/chart.jpg"'))throw Error('Viewer entry or map changed.');
const types={'.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.bin':'application/octet-stream'};
const file=fs.openSync(target,'w');
const write=text=>fs.writeFileSync(file,text);
try{
  write(parts[0]+'\n'+docs+'\n');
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
  const resources=new Map();
  for(const tag of document.querySelectorAll('script[data-path]')){
    resources.set(tag.dataset.path,URL.createObjectURL(new Blob([decode(tag.textContent)],{type:tag.dataset.mime})));
    tag.remove();
  }
  globalThis.elderAsset=path=>{
    if(!resources.has(path))throw Error('Missing packed asset '+path);
    return resources.get(path);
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
console.log({modules:Object.keys(js).length,assets:assets.length,bytes:fs.statSync(target).size});
