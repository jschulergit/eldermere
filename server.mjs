import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createReadStream,statSync} from 'node:fs';
const host='127.0.0.1',port=Number(process.argv[2]||4196);
const root=fileURLToPath(new URL('.',import.meta.url));
const mime={'.ktx2':'image/ktx2','.wasm':'application/wasm','.js':'text/javascript','.html':'text/html; charset=utf-8','.css':'text/css','.jpg':'image/jpeg','.webp':'image/webp','.png':'image/png','.bin':'application/octet-stream','.svg':'image/svg+xml','.woff2':'font/woff2','.txt':'text/plain'};
const app=http.createServer((req,res)=>{
  try{
    if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
    const p=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
    const file=path.resolve(root,'.'+(p==='/'?'/index.html':p));
    const type=mime[path.extname(file)];
    if(!file.startsWith(root)||!type)throw Error();
    const stat=statSync(file);
    if(!stat.isFile())throw Error();
    res.writeHead(200,{'Content-Type':type,'Content-Length':stat.size,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
    if(req.method==='HEAD')res.end();
    else createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }catch{res.writeHead(404).end('Not found');}
});
app.on('error',e=>{if(e.code!=='EADDRINUSE')throw e;console.log('Address already used.');});
app.listen(port,host,()=>console.log('Eldermere at http://'+host+':'+port+'/'));
