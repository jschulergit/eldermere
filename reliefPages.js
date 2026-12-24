// The worker and immediate path execute this same kernel. Keep all its
// dependencies local so the portable viewer can run it in a blob worker.
export function pageBaker(atlas,side,extent){
  const {min,max,abs,floor,round}=Math;
  const clamp=t=>min(1,max(0,t));
  const blend=(a,b,t)=>a+(b-a)*t;
  const pad=side+2,cache=new Float32Array(pad*pad);
  const columns=new Int32Array(pad),weight=new Float64Array(pad);
  const grass=new Uint16Array(pad),gravel=new Uint16Array(pad);
  const ledge=new Uint16Array(pad),sand=new Uint16Array(pad);
  const scan=(x,scale)=>floor(scale*x*512)&511;
  return function bake(ox,oz,h,slope,stride,x0,z0,fine,begin){
    // The extra vertex on each edge keeps derivatives continuous across
    // neighbouring pages. Use doubles for the survey weights until the
    // original Float32 displacement rounding point.
    for(let i=0;i<pad;i++){
      const x=ox+(i-1)*extent,u=x*.8+1024;
      columns[i]=floor(u)-x0;weight[i]=u-floor(u);
      grass[i]=scan(x,.37);gravel[i]=512+scan(x,.24);
      ledge[i]=scan(x,.081);sand[i]=512+scan(x,.059);
    }
    for(let j=0;j<pad;j++){
      const z=oz+(j-1)*extent,v=z*.8+1024,b=v-floor(v);
      const row=(floor(v)-z0)*stride;
      const grassRow=1024*scan(z,.37),gravelRow=1024*scan(z,.24);
      const ledgeRow=1024*(512+scan(z,.081)),sandRow=1024*(512+scan(z,.059));
      for(let i=0;i<pad;i++){
        const k=row+columns[i],a=weight[i],p=k*4+3,q=p+4*stride;
        const path=blend(blend(slope[p],slope[p+4],a),blend(slope[q],slope[q+4],a),b)/255;
        const incline=clamp((255-slope[p-2])*.032),coast=clamp((8590-h[k])/350);
        const chip=atlas[gravelRow+gravel[i]]/255-.36;
        const dry=(atlas[grassRow+grass[i]]/255-.37)*.079+.029*chip;
        const strata=.32*(atlas[ledgeRow+ledge[i]]/255-.635)+.074*chip;
        const shore=.205*(atlas[sandRow+sand[i]]/255-.628)+.036*chip;
        const detail=blend(blend(dry,strata,incline),shore,coast);
        const t=clamp(abs(path-.786)*9),rut=1-t*t*(3-2*t);
        cache[i+j*pad]=blend(detail,.14*chip,path)-rut*.033;
      }
    }
    for(let j=0;j<side;j++)for(let i=0;i<side;i++){
      const k=i+1+(j+1)*pad,offset=begin+4*(i+j*side);
      const y=cache[k],l=cache[k-1],r=cache[k+1],a=cache[k-pad],b=cache[k+pad];
      fine[offset]=round(255*clamp(.5+3.4*y));
      fine[offset+1]=round(255*clamp(.5+(l-r)*.25/extent));
      fine[offset+2]=round(255*clamp(.5+(a-b)*.25/extent));
      fine[offset+3]=round(255*clamp(1-2.3*max(0,l+r+a+b-4*y)));
    }
  };
}

function preparePages(factory){
  let bake,bytes;
  self.onmessage=({data})=>{
    if(data.atlas){
      bake=factory(data.atlas,data.side,data.extent);
      bytes=data.side*data.side*4;
      return;
    }
    const results=data.map(({id,x,z,h,slope,n,x0,z0})=>{
      const buffer=new Uint8Array(bytes);
      bake(x,z,h,slope,n,x0,z0,buffer,0);
      return {id,buffer};
    });
    self.postMessage(results,results.map(page=>page.buffer.buffer));
  };
}

// Predict a narrow strip ahead of the observer. This never touches the
// physical cache or controls when a tile becomes visible. A late prediction,
// camera cut, unavailable worker or survey boundary uses the local baker.
export function reliefPrefetch({atlas,side,extent,h,slope,N,span,key,pages}){
  const ready=new Map(),wanted=new Set(),queue=[];
  let worker,busy=false,disabled=typeof Worker==='undefined',lastX,lastZ,idle;
  function stop(){
    clearTimeout(idle);
    worker?.terminate();worker=null;busy=false;
    ready.clear();wanted.clear();queue.length=0;
  }
  function fail(){stop();disabled=true;}
  function start(){
    const code='('+preparePages.toString()+')('+pageBaker.toString()+');';
    const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    try{worker=new Worker(url);}finally{URL.revokeObjectURL(url);}
    worker.onerror=e=>{e.preventDefault();fail();};
    worker.onmessageerror=fail;
    worker.onmessage=({data})=>{
      for(const {id,buffer} of data)if(wanted.has(id)&&!pages.has(id))ready.set(id,buffer);
      busy=false;send();
    };
    worker.postMessage({atlas,side,extent});
  }
  function patch({x,z,id}){
    // The 10 m tile spans eight survey intervals. Include the two apron
    // samples and the final interpolation neighbour. Never clone the field.
    const n=11,x0=x*.8+1023,z0=z*.8+1023;
    const heights=new Uint16Array(n*n),slopes=new Uint8Array(n*n*4);
    for(let j=0;j<n;j++){
      const k=(z0+j)*N+x0;
      heights.set(h.subarray(k,k+n),j*n);
      slopes.set(slope.subarray(4*k,4*(k+n)),j*n*4);
    }
    return {id,x,z,x0,z0,n,h:heights,slope:slopes};
  }
  function send(){
    if(busy||disabled)return;
    const work=[];
    while(work.length<4&&queue.length){
      const tile=queue.shift();
      if(!ready.has(tile.id)&&!pages.has(tile.id))work.push(patch(tile));
    }
    if(!work.length)return;
    try{
      if(!worker)start();
      busy=true;worker.postMessage(work);
      clearTimeout(idle);idle=setTimeout(stop,10000);
    }catch{fail();}
  }
  function predict({x,z}){
    if(disabled)return;
    const dx=x-lastX,dz=z-lastZ,d=Math.hypot(dx,dz);
    lastX=x;lastZ=z;
    if(!(d>.05&&d<24))return;
    const aheadX=x+dx*16/d,aheadZ=z+dz*16/d;
    const u=Math.floor(aheadX/span),v=Math.floor(aheadZ/span);
    queue.length=0;wanted.clear();
    for(let j=v-4;j<=v+4;j++)for(let i=u-4;i<=u+4;i++){
      if(i< -127||i>126||j< -127||j>126)continue;
      const id=key(i,j);
      if(pages.has(id))continue;
      const cx=i*span+5,cz=j*span+5;
      const a=Math.max(0,Math.abs(cx-aheadX)-5),b=Math.max(0,Math.abs(cz-aheadZ)-5);
      if(a*a+b*b>34*34)continue;
      queue.push({x:i*span,z:j*span,id,d2:(cx-x)**2+(cz-z)**2});
    }
    queue.sort((a,b)=>a.d2-b.d2);
    if(queue.length>16)queue.length=16;
    for(const {id} of queue)wanted.add(id);
    for(const id of ready.keys())if(!wanted.has(id))ready.delete(id);
    send();
  }
  return {ready,predict,stop};
}
