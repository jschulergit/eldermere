import {species,sq,generator} from './ranges.js';
import {populationGrid} from './populationGrid.js';
import {marginFamilies} from './wildMargins.js';
import {viewerResponse,approaches,blockedStep} from './personalSpace.js';

const {abs,sin,cos,atan2,hypot,min,max,PI}=Math;
const tau=PI*2,cap=v=>max(0,min(1,v));
const moving={flee:1,roam:1,social:1,seek:1,hunt:1,chase:1};
const need=(value,rate,dt)=>cap(value+rate*dt);
const turn=(a,heading,dt)=>{
  const diff=heading-a.yaw;
  a.yaw+=atan2(sin(diff),cos(diff))*min(1,dt*(a.speed>3?13:8));
};

export function createLife(nav,land,survey,ecology){
  const random=generator(270322),pick=array=>array[(random()*array.length)|0];
  const records=[],groups=[],stats={paths:0,failed:0,chases:0,startles:0};
  const {region,x,z,cell}=nav,ground=land.heightAt;
  const point=id=>({x:x(id),z:z(id),id});
  let now=0,budget=0,viewer=null,nextSense=0;
  function nearby(p,r0,r1,component,avoid=[]){
    for(let k=0;k<14;k++){
      const angle=tau*random(),d=r0+random()*(r1-r0);
      const id=nav.nearest(p.x+sin(angle)*d,p.z+cos(angle)*d,4,component);
      if(id<0)continue;
      const dest=point(id);
      if(avoid.some(b=>sq(b,dest)<3)||land.trailAt(dest.x,dest.z)>.14)continue;
      return dest;
    }
    return point(p.spec?p.gate?.id??cell(p.x,p.z):p.id);
  }

  // The atlas holds positions and identities, with no rigs, searches or
  // decision timers for unloaded regions. Only loaded members join a herd.
  function group(range,type,count,base){
    const group={type,range,members:[],alarmUntil:0,roster:[]};
    groups.push(group);
    for(let i=0;i<count;i++){
      const variant=range.field?(i%6===0?'male':i%4===3?'young':'female'):
        i>=2&&i%3!==1&&type!=='squirrel'?'young':i%2?'female':'male';
      const scale=(variant==='young'?.61:variant==='female'?.94:1.07)*(.91+.16*random());
      const origin=range.grazing?.[i]??nearby(base,2,9,range.component,group.roster);
      const r={id:records.length,range,species:type,group,variant,scale,seed:1+(random()*1e8|0),spec:species[type],
        x:origin.x,z:origin.z,y:ground(origin.x,origin.z),yaw:random()*tau,live:null};
      group.roster.push(r);records.push(r);
    }
    return group;
  }
  for(const [i,r] of survey.ranges.entries()){
    if(i%3!==1)group(r,'deer',4+(i%3===0?2:1),r.home);
    if(i%3===1||i%7===0)group(r,'boar',4+i%2,r.berries[0]);
    if(i%4!==2)group(r,'rabbit',3+i%2,r.den||r.home);
    if(i%4!==2&&i%3!==1)group(r,'fox',1,r.berries[2]||r.home);
    if(i%3!==0||i===0)group(r,'squirrel',2+i%2,r.nuts[0]||r.home);
  }
  for(const [i,r] of (survey.fields||[]).entries()){
    group(r,i%2===0?'goat':'deer',min(r.grazing.length,12+(i*3+5)%7),r.home);
  }
  if(ecology)marginFamilies(nav,land,ecology,survey,groups,group);
  function spawn(r){
    const rng=generator(r.seed),{id,range,species,group,variant,scale,seed,spec,x,y,z,yaw}=r;
    const a={id,range,species,group,variant,scale,seed,spec,x,y,z,yaw,speed:0,phase:rng()*3,
      state:'idle',elapsed:0,duration:rng()*4,goal:null,path:[],index:0,gate:null,
      hunger:.17+rng()*.63,thirst:.13+rng()*.6,fatigue:rng()*.61,curiosity:rng(),climb:0,perch:0,
      food:null,quarry:null,notice:0,think:rng()*.38,rested:0,panic:0,play:now+rng()*19,aiDelay:0};
    if(!group.members.length){group.alarmUntil=0;group.threat=null;}
    group.members.push(a);
    if(r.saved){
      Object.assign(a,r.saved);r.saved=null;
    }else if(r.lookout){
      // A brief watchful pause on first waking. Never interrupt a route,
      // replay the pose on observation, or override an approaching threat.
      a.state='alert';a.duration=7+rng()*4;
      if(species==='fox')a.cool=now+a.duration;
    }else if(range.field){
      a.thirst*=.65;a.hunger*=.76;
      if(rng()<.72){a.state='graze';a.duration=2+rng()*9;}
    }else if(r.drinking){
      a.state='drink';a.duration=8+rng()*5;a.gate=a.food=r.drinking;a.thirst=.93;
    }else if(species==='boar'){
      a.hunger=.89;a.duration=rng()*2;
    }else if(species==='fox'){
      a.hunger=.67+rng()*.3;a.cool=now+rng()*4;
    }
    return a;
  }
  function retire(r,a){
    const herd=a.group.members;
    herd.splice(herd.indexOf(a),1);
    // A resting record has no moving objects or references to other actors.
    // Keep the tested shoreline connector if last seen at a drinking spot.
    r.x=a.x;r.z=a.z;r.y=ground(a.x,a.z);r.yaw=a.yaw;
    r.saved={hunger:a.hunger,thirst:a.thirst,fatigue:a.fatigue,gate:a.gate,phase:a.phase};
    if(a.state==='drink'||a.state==='forage'||a.state==='graze'){
      Object.assign(r.saved,{state:a.state,food:a.food,duration:max(.4,a.duration)});
    }
    a.quarry=null;
  }
  function change(a,state,duration){
    if(a.state!==state)a.elapsed=0;
    a.state=state;a.duration=duration;
  }
  function stop(a,state,duration){
    change(a,state,duration);a.path=[];a.index=0;a.speed=0;
    a.elapsed=0;a.goal=null;
  }
  const rootCell=a=>a.gate?.id??cell(a.x,a.z);
  function route(a,dest,state,action='idle',seconds=2){
    if(!dest||dest.id<0||a.climb>.001||budget<1)return false;
    const from=rootCell(a);
    if(region[dest.id]!==a.range.component||region[from]!==a.range.component)return false;
    budget--;stats.paths++;
    const ids=nav.route(from,dest.id,11500);
    if(!ids.length){stats.failed++;return false;}
    const p=ids.map(point);
    if(!a.gate&&p.length>1&&nav.clearLine(a.x,a.z,p[1].x,p[1].z))p.shift();
    const reach=a.spec.reach*a.scale;
    // Water and bark sit beyond the last full safe cell. Use only the
    // pre-tested spur and always rejoin the grid via the same gate.
    if(dest.kind==='water'||dest.kind==='tree'){
      const d=dest.kind==='water'?max(.02,dest.d-max(.23,reach*.92)):dest.d;
      p.push({x:dest.x+dest.dx*d,z:dest.z+dest.dz*d,gate:dest});
    }else if(['berries','nuts','burrow'].includes(dest.kind)){
      const u=p.length>1?p.at(-2):a;
      const dx=u.x-dest.x,dz=u.z-dest.z;
      const r=reach+(dest.kind==='berries'?.38:dest.kind==='burrow'?.28:0);
      // A bush can share the gate back from a drinking spur. Re-enter
      // that full dry cell before dropping the spur and starting to feed.
      const h=hypot(dx,dz),d=min(r,h,a.gate&&p.length===1?nav.step*.48:Infinity);
      if(h>.0001)p[p.length-1]={x:dest.x+dx*d/h,z:dest.z+dz*d/h};
    }
    if(approaches(a,p,viewer))return false;
    a.index=0;a.path=p;a.food=null;
    a.goal={dest,action,seconds};a.gate=p[0].gate||a.gate;
    change(a,state,Infinity);
    return true;
  }
  function arrive(a){
    const {dest,action,seconds}=a.goal;
    stop(a,action,seconds);a.food=dest;
    if(action==='climb')a.perch=1.12+random()*1.6;
    if(action==='rest')a.rested=now;
    if(action==='pounce'){a.quarry=null;a.cool=now+19;}
    if(dest.kind==='burrow')a.safeUntil=now+seconds;
  }
  function stride(a,dt){
    const running=a.state==='flee'||a.state==='chase';
    const pace=a.retreat?min(3.85,a.spec.run):running?a.spec.run:a.state==='hunt'?1.05:a.spec.walk;
    a.speed=min(pace*Math.sqrt(a.scale)*(a.state==='social'?1.6:1),a.speed+(running?19:5)*dt);
    let left=dt*a.speed;
    while(a.index<a.path.length){
      if(blockedStep(a,viewer)){a.quarry=null;stop(a,'alert',1.2);return;}
      const p=a.path[a.index],dx=p.x-a.x,dz=p.z-a.z,d=hypot(dx,dz);
      if(p.gate)a.gate=p.gate;
      if(d>.001){
        turn(a,atan2(dx,dz),dt);
        const advance=min(left,d);
        a.x+=dx*(advance/d);a.z+=dz*(advance/d);a.phase+=advance;
        left-=advance;
      }
      if(d>.001&&left<1e-7&&hypot(p.x-a.x,p.z-a.z)>1e-6)break;
      a.x=p.x;a.z=p.z;a.gate=p.gate||null;a.index++;
    }
    if(a.index>=a.path.length){arrive(a);a.retreat=false;}
  }
  function closest(a,list){
    let d=Infinity,best;
    for(const item of list){
      const dist=sq(a,item);
      if(dist<d){best=item;d=dist;}
    }
    return best;
  }
  function scatter(a,threat){
    if(a.climb>0){a.duration=max(3,a.duration);return true;}
    const r=a.range,bearing=atan2(a.x-threat.x,a.z-threat.z);
    if(a.species==='squirrel'){
      const tree=closest(a,r.trees);
      if(tree&&sq(a,tree)<24**2&&route(a,tree,'flee','climb',4+random()*6))return true;
    }
    if(a.species==='rabbit'&&r.den&&sq(a,r.den)<22**2&&sq(threat,r.den)>sq(a,threat)*.84&&random()<.55){
      if(route(a,r.den,'flee','rest',3+random()*3))return true;
    }
    let best=-Infinity,target;
    const zig=a.species==='rabbit';
    for(let j=0;j<10;j++){
      const angle=bearing+(random()-.5)*(zig?2.64:2.12);
      const d=(zig?.87:1.8)*a.spec.run*(.8+random()*.85);
      const id=nav.nearest(a.x+sin(angle)*d,a.z+cos(angle)*d,5,r.component);
      if(id<0)continue;
      const p=point(id);
      if(sq(p,threat)<=sq(a,threat)+6)continue;
      const score=Math.sqrt(sq(p,threat))+random()*5+(nav.clear(rootCell(a),id)?16:0);
      if(score>best){best=score;target=p;}
    }
    if(!target)target=nearby(a,4,12,r.component);
    return route(a,target,'flee','alert',1.1+random()*1.9);
  }
  function respond(a,neighbors){
    const rabbit=a.species==='rabbit',little=rabbit||a.species==='squirrel';
    const g=a.group;
    let threat=null;
    if(little&&!(now<a.safeUntil)){
      for(const b of neighbors){
        if(b.species!=='fox'||b.range.component!==a.range.component)continue;
        const near=b.state==='chase'?13:b.state==='hunt'?7:5;
        if(sq(a,b)<near**2){threat=b;break;}
      }
    }
    if(threat){
      if(now>g.alarmUntil)stats.startles++;
      g.threat={x:threat.x,z:threat.z};
      g.alarmUntil=now+.81;
      a.panic=now+(rabbit?1.93:1.12);
      a.quarry=null;
    }
    if(g.alarmUntil>now||a.panic>now){
      if(a.climb>0){a.duration=max(3,a.duration);return true;}
      if(a.state!=='flee'||(rabbit&&now>a.notice)){
        if(scatter(a,g.threat))a.notice=now+(rabbit?.63:1.45);
      }
      return true;
    }
    return false;
  }
  function hunt(a,neighbors){
    if(a.species!=='fox'||a.state==='pounce'||now<a.cool)return false;
    if(a.quarry?.slot===-1){a.quarry=null;stop(a,'alert',1);}
    if(!a.quarry){
      if(a.hunger<.42||a.thirst>.89||a.state==='drink'||a.state==='rest')return false;
      const prey=neighbors.filter(b=>b.species==='rabbit'&&b.range.component===a.range.component&&
        !(now<b.safeUntil)&&sq(a,b)<34**2&&b.state!=='climb');
      a.quarry=closest(a,prey);
      if(!a.quarry)return false;
      a.deadline=now+11.5;a.repath=0;
    }
    const b=a.quarry,d=sq(a,b);
    if(d<1.65**2||now>a.deadline||d>43**2||now<b.safeUntil){
      a.cool=now+13+random()*12;a.quarry=null;
      stop(a,d<1.65**2?'pounce':'alert',d<1.65**2?.79:1.8);
      return true;
    }
    if(now<a.repath&&moving[a.state])return true;
    const chase=d<14**2||b.state==='flee'||a.state==='chase';
    if(chase&&a.state!=='chase')stats.chases++;
    a.repath=now+(chase?.38:1.3);
    const dest=point(rootCell(b));
    if(!route(a,dest,chase?'chase':'hunt','alert',.5)){
      a.quarry=null;a.cool=now+4;return false;
    }
    return true;
  }
  function choose(a,night,dusk){
    const r=a.range,type=a.species,lead=a.group.members[0],small=type==='squirrel'||type==='rabbit';
    const doze=type==='squirrel'?night:type==='fox'||type==='boar'?1-night-dusk:.5-dusk;
    const fed=type==='squirrel'?r.nuts:r.berries;
    const rest=a.fatigue>.8||doze>.5&&random()<doze*.72&&now-a.rested>6;
    const family=a.group.members;
    // Avoid arriving at the same patch as another family member.
    function vacant(items){
      const empty=items.filter(p=>family.every(b=>b===a||b.food!==p&&b.goal?.dest!==p));
      return empty.length?empty:items;
    }
    function visit(items,action,seconds){
      if(!items.length)return false;
      const choices=vacant(items);
      return route(a,random()<.3?pick(choices):closest(a,choices),'seek',action,seconds);
    }
    if(r.field){
      // Independent feeding and resting within a cohesive grazing group.
      // Reserve each tuft until its occupant moves to keep horns apart.
      if(a.thirst>.76){
        const open=r.water.filter(p=>family.every(b=>b===a||b.food!==p&&b.goal?.dest!==p));
        if(open.length&&visit(open,'drink',4+random()*3))return;
      }
      if(rest){a.rested=now;stop(a,'rest',6+random()*11);return;}
      if(a.hunger>.65&&random()<.18&&visit(r.berries,'forage',5+random()*3))return;
      if(a.hunger>.6&&sq(a,r.home)<17**2&&random()<.54){stop(a,'graze',4+random()*5);return;}
      let score=Infinity,best;
      for(const p of r.grazing){
        if(sq(a,p)<2||family.some(b=>b!==a&&(sq(b,p)<6||b.goal?.dest===p)))continue;
        if(approaches(a,[p],viewer))continue;
        const d=sq(p,a)+.32*sq(p,lead)+random()*75;
        if(d<score){score=d;best=p;}
      }
      if(best&&route(a,best,a!==lead&&sq(a,lead)>21**2?'social':'roam','graze',5+random()*9))return;
      stop(a,'graze',2+random()*4);return;
    }
    const effort=dusk>.46?.065:0;
    if(a.thirst>.66-effort&&a.thirst>=a.hunger-.17){
      if(visit(r.water,'drink',3.4+random()*4))return;
    }
    if(a.hunger>.6-effort&&fed.length){
      if((type==='deer'||type==='rabbit')&&random()<.5){
        const grass=nearby(a,2,10,r.component,family);
        if(route(a,grass,'seek','graze',4+random()*4))return;
      }
      if(visit(fed,'forage',4+random()*5))return;
    }
    if(rest){
      const refuge=type==='squirrel'?'tree':type==='rabbit'?'burrow':'shade',duration=6+random()*10+(doze>.7?10:0);
      if(refuge==='tree'&&visit(r.trees,'climb',duration))return;
      if(refuge==='burrow'&&r.den&&route(a,r.den,'seek','rest',duration))return;
      if(route(a,nearby(r.home,3,12,r.component,family),'seek','rest',duration))return;
    }
    if(type==='boar'&&r.mud&&random()<.23&&sq(a,r.mud)<82**2&&route(a,r.mud,'seek','rest',7))return;
    if(a!==lead&&sq(a,lead)>(small?14:22)**2&&lead.state!=='flee'){
      const near=nearby(lead,3,8,r.component,family);
      if(route(a,near,'social','idle',1+random()*2))return;
    }
    if(type==='squirrel'&&a.play<now){
      a.play=now+10+random()*16;
      if(random()<.45&&visit(r.trees,'climb',3+random()*4))return;
      const partner=family.find(b=>b!==a);
      if(partner&&route(a,nearby(partner,1,4,r.component),'social','alert',1.1))return;
    }
    if(a.curiosity>.8&&random()<.43){
      a.curiosity=0;stop(a,'alert',1.3+random()*2);return;
    }
    const centre=a!==lead&&sq(a,lead)<38**2?lead:r.home;
    const destination=nearby(centre,small?3:6,small?16:32,r.component,family);
    const eat=(type==='rabbit'||type==='deer'||type==='boar')&&random()<.41;
    if(!route(a,destination,'roam',eat?(type==='boar'?'forage':'graze'):'idle',1.5+random()*4.5))stop(a,'idle',1);
  }

  // Named views are lightweight entries in the atlas until visited.
  const samples={};
  for(const g of groups){
    const a=g.roster[0],r=a.range,n=g.type;
    if(!samples[n]&&r.home.y>3&&r.home.y<68&&r.trees.length>6)samples[n]=a;
    if(n==='deer'&&!r.field&&r.water[0]?.kind==='water'&&!r.water[0].level&&sq(r.home,r.water[0])<105**2){
      const p=r.water[0],d=max(.02,p.d-.92*a.spec.reach*a.scale);
      Object.assign(a,{x:p.x+p.dx*d,z:p.z+p.dz*d,yaw:atan2(p.dx,p.dz),drinking:p});
      a.y=ground(a.x,a.z);
      if(!samples.water||abs(p.x)+abs(p.z)<abs(samples.water.x)+abs(samples.water.z))samples.water=a;
    }
    if(n==='boar'&&!samples.berries&&r.berries[0]?.y>2)samples.berries=a;
  }
  for(const a of records)samples[a.species]??=a;
  const herds=groups.filter(g=>g.range.field);
  samples.herd=herds[0]?.roster[0];
  samples.stags=(herds[7]||herds.find(g=>g.type==='deer'))?.roster[0];
  for(const a of records){
    if(a.species!=='fox')continue;
    const rabbit=records.find(b=>b.species==='rabbit'&&sq(a,b)>16**2&&sq(a,b)<27**2&&nav.clear(cell(a.x,a.z),cell(b.x,b.z)));
    if(rabbit){samples.pursuit=a;a.prey=rabbit;break;}
  }
  const grid=populationGrid(land,records,spawn,retire);
  const {animals}=grid;
  function stream(eye){
    if(!eye||!grid.refresh(eye))return;
    nextSense=0;
    // Routes and pursuits have no references to actors that just unloaded.
    for(const a of animals)if(a.quarry?.slot===-1){a.quarry=null;stop(a,'alert',1);}
    const hunter=samples.pursuit?.live,prey=samples.pursuit?.prey.live;
    if(hunter&&!hunter.started&&prey){
      hunter.started=true;hunter.cool=0;budget=2;hunt(hunter,[prey]);
    }
  }
  function visit(entry,eye){
    const marker=records[entry.id];
    viewer=null;
    stream(eye||marker.live||marker);
    return marker.live;
  }
  const buckets=new Map();
  const hash=(x,z)=>Math.floor(x/40)+Math.floor(z/40)*128;
  function neighbors(a){
    const center=hash(a.x,a.z),result=[];
    for(let k=-1;k<=1;k++)for(let j=-1;j<=1;j++){
      const list=buckets.get(center+k*128+j);
      if(list)for(const b of list)if(b!==a)result.push(b);
    }
    return result;
  }
  function update(dt,eye,hour,focus=null,keepLensClear=false){
    viewer=focus?null:eye;
    stream(eye||focus);
    if(dt<=0)return;
    now+=dt;
    const night=cap((Math.abs(hour-12)-5.25)*.85);
    const dusk=cap(1-abs(abs(hour-12)-6)/2.3);
    if(now>=nextSense){
      buckets.clear();
      for(const b of animals){
        const k=hash(b.x,b.z);
        if(!buckets.has(k))buckets.set(k,[]);
        buckets.get(k).push(b);
      }
      nextSense=now+.24;
    }
    budget=28;
    for(const a of animals){
      // A low tracking camera can be on a herd member's route. Keep the
      // normal stand-off buffer at the lens while the watched stag ignores
      // it. Beyond the buffer the rest of the herd grazes freely.
      if(keepLensClear)viewer=a!==focus&&(a.retreat||sq(a,eye)<3.16**2)?eye:null;
      const near=focus?sq(a,focus)<78**2:eye&&sq(a,eye)<78**2;
      a.aiDelay+=dt;
      if(!near&&a.aiDelay<.2)continue;
      const t=a.aiDelay;a.aiDelay=0;a.elapsed+=t;a.duration-=t;
      const f=a.state,feedingNow=f==='forage'||f==='graze';
      a.hunger=need(a.hunger,feedingNow?-.174:f==='rest'?.0022:.0087+a.speed*.0012,t);
      a.thirst=need(a.thirst,f==='drink'?-.245:.0068+a.speed*.0013,t);
      a.fatigue=need(a.fatigue,f==='rest'||f==='climb'?-.114:.002+a.speed*.0025,t);
      a.curiosity=need(a.curiosity,.019,t);
      a.think-=t;
      const avoiding=near&&viewer&&viewerResponse(nav,a,viewer,now,stop,stats);
      if(!avoiding&&a.think<=0){
        a.think=(near?.14:.43)+random()*.12;
        const list=a.species==='fox'||a.species==='rabbit'||a.species==='squirrel'?neighbors(a):[];
        if(!respond(a,list)&&a.state!=='climb'&&!hunt(a,list)&&a.duration<=0)choose(a,night,dusk);
      }
      if(moving[a.state])stride(a,t);
      else if(a.food){
        const p=a.food;
        if(p.kind==='tree'||p.kind==='water')turn(a,atan2(p.dx,p.dz),t);
        else if(sq(a,p)>.01)turn(a,atan2(p.x-a.x,p.z-a.z),t);
      }
      if(a.state==='climb'){
        a.climb=max(0,min(a.perch,a.climb+(a.duration>0?2.65:-1.88)*t));
        if(!a.climb&&a.duration<=0)stop(a,'alert',.84);
      }
      a.y=ground(a.x,a.z)+a.climb;
      grid.relocate(a);
    }
  }
  return {animals,records,groups,herds,stats,samples,update,grid,visit,get time(){return now;}};
}
