// Asynchronous GPU timestamps. Neither path blocks a frame to read a query.
const mb=b=>(b/1048576).toFixed(1)+' MiB';
export function monitor(api,textureStats){
  const panel=document.getElementById('performance'),list=document.getElementById('passTimes');
  const control=document.getElementById('timings');
  let sample=0,label='',values={},last=-1000;
  let session=null;
  const show=()=>{
    panel.hidden=!control.checked;
    session=control.checked?{}:null;
    label='';values={};last=-1000;
    if(session)panel.dataset.samples='0';
  };
  control.onchange=show;
  control.checked=new URLSearchParams(location.search).has('stats');show();
  window.addEventListener('keydown',e=>{
    if(e.code==='F8'&&!e.repeat){e.preventDefault();control.checked=!control.checked;show();}
  });
  const put=(token,source,times)=>{
    if(!session||token!==session)return;
    if(source!==label){values={};label=source;}
    for(const name of Object.keys(values))if(!(name in times))delete values[name];
    for(const [name,ms] of Object.entries(times)){
      if(ms>=0&&Number.isFinite(ms))values[name]=values[name]===undefined?ms:.8*values[name]+.2*ms;
    }
    sample++;
  };
  const cells=[];
  const setText=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
  const refresh=(frame,info={})=>{
    const now=performance.now();if(now-last<380)return;last=now;
    const t=textureStats(),v=info.terrain;
    const fmt=t.count?t.format+' · '+mb(t.bytes):'Original maps';
    const engine=document.getElementById('engine');
    const native=Math.floor(innerWidth*Math.max(1,devicePixelRatio))===frame.width;
    setText(engine,api+' · '+(native?'Native resolution':'Scaled viewport')+' · '+fmt);
    if(!session)return;
    setText(document.getElementById('perfTitle'),api);
    setText(document.getElementById('perfMode'),label||'Sampling…');
    const rows=Object.entries(values).map(([name,x])=>[name,x.toFixed(2)+' ms']);
    if(rows.length)rows.push(['Pass sum',Object.values(values).reduce((x,y)=>x+y,0).toFixed(2)+' ms']);
    rows.push(['Viewport',frame.width+' × '+frame.height],['Texture payload',mb(t.bytes)]);
    if(v){
      rows.push(['Terrain pages',v.pages+' / '+v.capacity],['Page budget',v.vtMB+' MiB']);
      if(v.evicted!==undefined)rows.push(['Page evictions',v.evicted]);
      if(info.scene)rows.push(['Mesh buffers',info.scene.meshMB.toFixed(1)+' MiB'],['Mesh instances',info.scene.instances.toLocaleString()]);
      if(info.prairie)rows.push(['Meadow sites',info.prairie.meadowSites.toLocaleString()]);
    }
    while(cells.length<rows.length){
      const cell=[document.createElement('dt'),document.createElement('dd')];
      cells.push(cell);list.append(...cell);
    }
    while(cells.length>rows.length)for(const node of cells.pop())node.remove();
    rows.forEach(([name,val],i)=>{setText(cells[i][0],name);setText(cells[i][1],val);});
    if(label)panel.dataset.samples=sample;
  };
  return {put,refresh,get session(){return session;}};
}
export function gpuTimers(device,meter){
  const enabled=device.features.has('timestamp-query');
  const allocate=()=>Array.from({length:3},()=>({
    querySet:device.createQuerySet({type:'timestamp',count:48}),
    buf:device.createBuffer({size:384,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}),
    read:device.createBuffer({size:384,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}),pending:false
  }));
  let slots,slot,labels,host,token;
  return {
    begin(){
      token=meter.session;
      if(!token)return;
      slot=enabled?(slots??=allocate()).find(s=>!s.pending):null;
      labels=[];host={};
    },
    run(encoder,label,descriptor,fn){
      if(!token||(enabled&&!slot)){
        const pass=descriptor?encoder.beginRenderPass(descriptor):encoder.beginComputePass();
        fn(pass);pass.end();return;
      }
      const desc={label,...descriptor},i=labels.length*2;
      if(slot)desc.timestampWrites={querySet:slot.querySet,beginningOfPassWriteIndex:i,endOfPassWriteIndex:i+1};
      labels.push(label);
      const start=slot?0:performance.now();
      const pass=descriptor?encoder.beginRenderPass(desc):encoder.beginComputePass(desc);
      fn(pass);pass.end();if(!slot)host[label]=performance.now()-start;
    },
    submit(encoder){
      if(!token){device.queue.submit([encoder.finish()]);return;}
      const s=slot,names=labels,n=names.length*2,session=token;
      if(s){encoder.resolveQuerySet(s.querySet,0,n,s.buf,0);encoder.copyBufferToBuffer(s.buf,0,s.read,0,n*8);}
      device.queue.submit([encoder.finish()]);
      if(!s){if(!enabled)meter.put(session,'CPU encoding · no GPU timestamps',host);return;}
      s.pending=true;
      s.read.mapAsync(GPUMapMode.READ).then(()=>{
        if(meter.session!==session){s.read.unmap();return;}
        const t=new BigUint64Array(s.read.getMappedRange()),samples={};
        names.forEach((name,i)=>{samples[name]=Number(t[i*2+1]-t[i*2])/1e6;});
        s.read.unmap();meter.put(session,'GPU time · smoothed',samples);
      }).catch(()=>{}).finally(()=>{s.pending=false;});
    }
  };
}
export function glTimers(gl,meter){
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pool=[];let current,token;
  return {
    begin(){
      if(token!==meter.session){
        for(const queries of pool)for(const [,query] of queries)gl.deleteQuery(query);
        pool.length=0;
        token=meter.session;
      }
      if(!token)return;
      if(ext){
        const invalid=gl.getParameter(ext.GPU_DISJOINT_EXT);
        while(pool.length){
          const first=pool[0],q=first.at(-1)?.[1];
          if(!invalid&&q&&!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))break;
          const times={};
          for(const [name,obj] of pool.shift()){
            if(!invalid)times[name]=gl.getQueryParameter(obj,gl.QUERY_RESULT)/1e6;
            gl.deleteQuery(obj);
          }
          if(!invalid)meter.put(token,'GPU time · smoothed',times);
        }
      }
      current=[];
    },
    run(label,fn){
      if(!token)return fn();
      if(ext&&pool.length<4){
        const q=gl.createQuery();
        gl.beginQuery(ext.TIME_ELAPSED_EXT,q);fn();gl.endQuery(ext.TIME_ELAPSED_EXT);current.push([label,q]);
      }else{
        const t=performance.now();fn();if(!ext)current.push([label,performance.now()-t]);
      }
    },
    end(){
      if(!token)return;
      if(ext){if(current.length)pool.push(current);}
      else meter.put(token,'CPU submission · no GPU timestamps',Object.fromEntries(current));
    }
  };
}
