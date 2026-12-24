import {towns,bridges,roads} from './routes.js';
import {bridgeHeight} from './crossings.js';

const centre={name:'Fountain Court',x:-84,z:74,y:5,slug:'fountaincourt'};
function relative(site,x,y,z){
  const a=site.yaw||0,s=Math.sin(a),c=Math.cos(a);
  return [site.x+c*x+s*z,site.y+y,site.z+c*z-s*x];
}
export const townStops=[centre,...towns].map((site,i)=>{
  const {x,z,y,name,slug,size}=site;
  const small=size==='small';
  const p=!i?[x-.26,7,z-7]:
    i%3===1?relative(site,-2.2,small?3.6:4.65,small?9.5:12):
    i%3===2?relative(site,small?8.7:11.64,2.58,1.2):
    relative(site,small?.62:1.26,small?1.97:2.24,small?8.86:10.35);
  return [name,p,[x,y+(i?2.15:2),z],null,slug,site];
});
export const bridgeStops=[['Stonebridge',[-34,7.67,52.6],[11,7.27,53],null,'stonebridge',{x:0,z:53}],
  ...bridges.map(site=>{
    const {x,z,yaw,name,length}=site;
    const d=Math.sin(yaw),c=Math.cos(yaw);
    const local=(s,b,y)=>[x+d*s+c*b,y,z+c*s-d*b];
    const start=-length*.5+1.5,end=start+Math.min(length*.68,29);
    const p=local(start,-1.1,bridgeHeight(site,start)+1.83);
    return [name,p,local(end,0,bridgeHeight(site,end)+1.22),null,name.toLowerCase().replaceAll(' ',''),site];
  })
];

export function visitView(spot){
  const [,p,target,,,site]=spot;
  if(townStops.includes(spot)){
    const angle=document.getElementById('townAngle').value;
    if(angle==='yard'){
      if(site===centre)return [[-175,7.55,41.65],[-177,6,33]];
      return site.size==='small'?
        [relative(site,-8.34,2.53,5.36),relative(site,-10.13,1.05,14.13)]:
        [relative(site,-11.9,2.6,-8.62),relative(site,-19,1.03,-9.63)];
    }
    if(angle==='above'){
      if(site===centre)return [[-54,76,135],[-105,6,51]];
      if(site.slug==='saltwick')return [[194,46,1054],[169,9,1048]];
      const d=site.size==='small'?32:42;
      return [relative(site,site.seed%2?d*.61:-d*.61,d*.94,d),relative(site,0,2,0)];
    }
  }else if(bridgeStops.includes(spot)&&document.getElementById('bridgeAngle').value==='above'){
    if(!site.length)return [[-8,25,120],[0,5,53]];
    const {x,z,length,yaw}=site,h=bridgeHeight(site,0),side=length*.66+8;
    return [[x+Math.cos(yaw)*side+Math.sin(yaw)*length*.32,h+length*.31+4,
      z-Math.sin(yaw)*side+Math.cos(yaw)*length*.32],[x,h-.95,z]];
  }
  return [p,target];
}

export function overBridge(p,floor){
  for(const b of bridges){
    const x=p.x-b.x,z=p.z-b.z;
    if(Math.abs(x)+Math.abs(z)>b.length*.71+7)continue;
    const s=Math.sin(b.yaw),c=Math.cos(b.yaw);
    const u=x*c-z*s,v=x*s+z*c;
    if(Math.abs(u)>3.55||Math.abs(v)>b.length*.5+.4)continue;
    const y=bridgeHeight(b,v);
    // Keep the arches open to low flights underneath the span.
    if(p.y>y-.57)return Math.max(floor,y+1.14);
  }
  return floor;
}

export function merchantMap(visit,woodland,animalStops){
  const el=id=>document.getElementById(id);
  const params=new URLSearchParams(location.search);
  if(params.has('above'))el('townAngle').value=el('bridgeAngle').value='above';
  if(params.has('yard'))el('townAngle').value='yard';
  const chart=el('chart'),layer=el('merchant');
  const tabs=[...document.querySelectorAll('[data-layer]')];
  const pins=[];
  const map=el('habitats'),ctx=map.getContext('2d'),scale=1200/2560;
  const watch=a=>visit(animalStops.find(s=>s[4]===a.species),a);
  // Pointer and keyboard navigation both give the worker a head start.
  function preview(button,choose){
    button.addEventListener('pointerenter',choose);
    button.addEventListener('focus',choose);
  }
  preview(el('stagView'),()=>woodland.prewarm('deer',woodland.selectEvent('showcase')));
  for(const spot of animalStops){
    const list=woodland.byType[spot[4]];
    const button=document.createElement('button');
    const dot=document.createElement('i'),count=document.createElement('small');
    dot.style.background=list[0].spec.color;count.textContent=list.length;
    button.append(dot,spot[0],count);button.onclick=()=>visit(spot);
    preview(button,()=>woodland.prewarm(spot[4]));
    el('animalViews').append(button);
  }
  for(const b of document.querySelectorAll('#encounters button,#herdViews button')){
    preview(b,()=>woodland.prewarm(null,woodland.selectEvent(b.value)));
    b.onclick=()=>watch(woodland.selectEvent(b.value));
  }
  function drawAnimals(){
    ctx.clearRect(0,0,1200,1200);
    const life=woodland.life;
    el('localCount').textContent=life.animals.length+' active nearby · '+life.records.length.toLocaleString()+' across the islands';
    // The quiet dots are last-known locations. Picking one brings the
    // camera there before the local simulation resumes.
    ctx.globalAlpha=.55;
    for(const a of life.records){
      if(a.live)continue;
      ctx.fillStyle=a.spec.color;
      ctx.beginPath();ctx.arc(600+a.x*scale,600+a.z*scale,3.5,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;
    for(const a of woodland.life.animals){
      const x=600+a.x*scale,y=600+a.z*scale;
      ctx.fillStyle=a.spec.color;ctx.lineWidth=1.55;ctx.strokeStyle='#10221d';
      ctx.beginPath();ctx.arc(x,y,woodland.focus===a?10:5.1,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
  }
  function animalAt(e){
    const r=map.getBoundingClientRect(),x=((e.clientX-r.left)/r.width-.5)*2560,z=((e.clientY-r.top)/r.height-.5)*2560;
    let best,distance=(13*2560/r.width)**2;
    for(const record of woodland.life.records){
      const a=record.live||record;
      const d=(a.x-x)**2+(a.z-z)**2;
      if(d<distance){best=a;distance=d;}
    }
    return best;
  }
  map.onpointerdown=e=>{
    const best=animalAt(e);
    if(best)woodland.prewarm(best.species,best);
  };
  map.onclick=e=>{
    const best=animalAt(e);
    if(best){e.stopPropagation();watch(best);}
  };
  let repaint;
  function stopDrawing(){clearInterval(repaint);}
  el('panel').addEventListener('close',stopDrawing);
  // The original riverfront, six-arch bridge and mill lanes close the
  // central link between the surveyed eastern and western roads.
  const old=[
    [[-358,100],[-325,107],[-301,122],[-271,160],[-246,219],[-226,248],[-201,254],[-175,246],[-143,226],[-125,207],[-96,170],[-89,139],[-105,101],[-106,53],[-84,53],[-84,74]],
    [[-84,53],[-48,53]],[[48,53],[75,52],[103,42],[146,19],[170,17],[216,53],[239,90],[274,137],[308,147],[327,114],[348,75],[354,48]]
  ];
  const line=p=>'<polyline points="'+p.map(v=>v.join(',')).join(' ')+'"/>';
  const span=b=>{
    const dx=Math.sin(b.yaw)*b.length/2,dz=Math.cos(b.yaw)*b.length/2;
    return '<line x1="'+(b.x-dx)+'" y1="'+(b.z-dz)+'" x2="'+(b.x+dx)+'" y2="'+(b.z+dz)+'"/>';
  };
  layer.innerHTML=[...old,...roads].map(line).join('')+bridges.map(span).join('')+'<line x1="-48" y1="53" x2="48" y2="53"/>';
  for(const [stops,id,key] of [[townStops,'townViews','towns'],[bridgeStops,'bridgeViews','bridges']]){
    stops.forEach((spot,i)=>{
      const [title,,,,,site]=spot;
      const button=document.createElement('button'),pin=document.createElement('button');
      const n=document.createElement('small');n.textContent=i+1;
      button.append(n,title);
      pin.className='routePin'+(key==='bridges'?' crossing':'');
      pin.textContent=i+1;pin.title=title;pin.setAttribute('aria-label',title);pin.tabIndex=-1;
      pin.style.left=(50+site.x/25.6)+'%';pin.style.top=(50+site.z/25.6)+'%';
      for(const item of [pin,button]){
        item.onclick=e=>{e.stopPropagation();visit(spot);};
        for(const evt of ['pointerenter','pointerleave','focus','blur'])item.addEventListener(evt,()=>{
          const hot=evt==='pointerenter'||evt==='focus';
          pin.classList.toggle('hot',hot);button.classList.toggle('hot',hot);
        });
      }
      el(id).append(button);chart.append(pin);pins.push([pin,key]);
    });
  }
  function show(key){
    stopDrawing();
    if(key==='animals'){
      drawAnimals();repaint=setInterval(drawAnimals,300);
    }
    el('atlas').dataset.layer=key;
    for(const t of tabs){
      const active=t.dataset.layer===key;
      t.setAttribute('aria-pressed',String(active));
      el(t.dataset.layer).hidden=!active;
    }
    for(const [pin,k] of pins)pin.hidden=k!==key;
    el('mapHint').textContent=key==='places'?'Select a viewpoint or click anywhere on the map to fly there.':
      key==='animals'?'Bright dots are active. Select a dim dot to visit its area. Press V to switch animals.':
      key==='towns'?'Pick a view and a town. Gold lines follow the merchant roads.':'Pick a view and a bridge. Blue spans join the merchant roads.';
  }
  for(const t of tabs)t.onclick=()=>show(t.dataset.layer);
  show('places');
  return spot=>show(townStops.includes(spot)?'towns':bridgeStops.includes(spot)?'bridges':animalStops.includes(spot)?'animals':'places');
}
