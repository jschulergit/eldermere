import * as T from 'three';
import {makeBeast,beastDispose} from './beasts.js';
import {species,sq,survey} from './ranges.js';
import {buildNavigation} from './navigation.js';
import {createLife} from './animalLife.js';
import {pastures} from './pastures.js';
import {carvePonds} from './ponds.js';
import {distantFauna} from './distantFauna.js';
import {createForage} from './forage.js';
import {clearings} from './underwood.js';
import {stands} from './grove.js';
import {pathDisplay} from './pathDisplay.js';
import {foliageUniforms} from './foliage.js';

const {sin,cos,atan2,min,max,abs,sqrt,PI}=Math;
const el=id=>document.getElementById(id);
export const animalStops=Object.entries(species).map(([k,s])=>[s.name,null,null,null,k]);
const labels={idle:'Watching',roam:'Roaming',alert:'Listening',climb:'In the branches',drink:'Drinking',
  hunt:'Stalking',pounce:'Pouncing',chase:'Chasing',graze:'Grazing',forage:'Foraging',flee:'Fleeing',rest:'Resting',social:'Rejoining group'};
export function activity(a){
  const kind=a.goal?.dest.kind||a.food?.kind;
  if(a.state==='seek'){
    if(a.goal.action==='drink')return 'Seeking water';
    if(a.goal.action==='rest')return 'Seeking shelter';
    return kind==='tree'?'To the trees':kind==='berries'?'Seeking berries':'Seeking food';
  }
  if(a.state==='forage')return kind==='berries'?'Eating berries':kind==='nuts'?'Eating acorns':'Rooting';
  if(a.state==='social'&&a.species==='squirrel')return 'Playing';
  if(a.state==='rest'&&kind==='wallow')return 'Wallowing';
  if(a.state==='climb'&&a.climb<a.perch)return 'Climbing';
  return labels[a.state];
}
// A soft contact patch follows each animal over uneven ground between
// shadow-map refreshes. Project each corner at the actual terrain height.
function contacts(scene,ground){
  const count=72,steps=5,n=(steps+1)**2;
  const geometry=new T.BufferGeometry(),pos=new T.BufferAttribute(new Float32Array(count*n*3),3);
  const indices=[],uv=[];
  for(let k=0;k<count;k++)for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
    uv.push(i/steps,j/steps);
    if(j===steps||i===steps)continue;
    const a=n*k+j*(steps+1)+i,b=a+steps+1;
    indices.push(a,b,a+1,a+1,b,b+1);
  }
  geometry.setIndex(indices);geometry.setAttribute('position',pos);
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  const c=document.createElement('canvas');c.width=c.height=64;
  const g=c.getContext('2d'),t=g.createRadialGradient(32,32,0,32,32,32);
  t.addColorStop(0,'#ffffffc0');t.addColorStop(.56,'#ffffff61');t.addColorStop(1,'#ffffff00');
  g.fillStyle=t;g.fillRect(0,0,64,64);
  const m=new T.Mesh(geometry,new T.MeshBasicMaterial({color:0x160f0a,transparent:true,map:new T.CanvasTexture(c),
    depthWrite:false,opacity:.62,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  m.name='Wildlife contact shadows';m.frustumCulled=false;scene.add(m);
  let used=0;
  return {
    add(a){
      if(used===count||a.climb>.06)return;
      const width=a.spec.body*a.scale*.69,depth=a.spec.space*a.scale*.847;
      const dx=sin(a.yaw),dz=cos(a.yaw);
      for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
        const u=(2*i/steps-1)*width,v=(2*j/steps-1)*depth;
        const x=a.x+dz*u+dx*v,z=a.z-dx*u+dz*v;
        pos.setXYZ(n*used+j*(steps+1)+i,x,ground(x,z)+.012,z);
      }
      used++;
    },
    finish(){
      geometry.setDrawRange(0,6*steps*steps*used);
      if(used){pos.clearUpdateRanges();pos.addUpdateRange(0,3*n*used);pos.needsUpdate=true;}
      m.visible=used>0;used=0;
    }
  };
}
export function createWoodland(scene,land,ecology,rocks){
  const obstacles=[...rocks.obstacles,...Object.values(stands).flat().map(([x,z,h])=>({x,z,r:.032*h}))];
  const nav=buildNavigation(land,obstacles,clearings);
  const habitat=survey(land,nav,ecology);
  habitat.fields=pastures(land,nav,ecology,habitat);
  carvePonds(land,nav,habitat);
  const life=createLife(nav,land,habitat),{animals}=life;
  const forage=createForage(scene,land,habitat.foods);
  const display=pathDisplay(scene,land,nav,life);
  const models=new Map(),ground=land.heightAt;
  const distant=distantFauna(scene,land);
  const shadow=contacts(scene,ground);
  let hartView=-.064,riseBlend=0,showcase=false,cinematic=false,focus=null,panorama=false,followAngle=0,aim=0,readout='',retry=0;
  const byType=Object.fromEntries(Object.keys(species).map(k=>[k,life.records.filter(a=>a.species===k)]));
  const options={waterhole:a=>a.state==='drink'||a.goal?.action==='drink',
    berries:a=>a.food?.kind==='berries'||a.goal?.dest.kind==='berries',
    pursuit:a=>a.state==='chase'||a.state==='hunt'};
  function selectEvent(tag){
    if(tag==='showcase')return {...life.samples.stags,showcase:true};
    if(tag==='herd'||tag==='stags'){
      const match=life.samples[tag];
      return match?{...match,panorama:true}:life.samples.deer;
    }
    const filtered=animals.filter(options[tag]);
    const fallback=life.samples[tag==='waterhole'?'water':tag];
    if(fallback?.live&&options[tag](fallback.live)&&fallback.live!==focus)return fallback.live;
    const actual=filtered.filter(a=>a.state!=='seek');
    const choices=actual.length?actual:filtered;
    return choices.find(a=>a!==focus&&a.variant!=='young')||choices[0]||
      fallback||life.samples.deer;
  }

  // The naturalist camera is a passive observer. Taking control returns the
  // eye to the animal senses and lets a low fly-by startle a nearby animal.
  function release(){
    focus=null;panorama=showcase=false;document.body.classList.remove('observing');
  }
  const framing={deer:[4.62,1.48],boar:[3.43,1.19],fox:[2.24,.79],rabbit:[1.32,.52],squirrel:[.91,.43],goat:[3.6,1.15]};
  const watchPoint=new T.Vector3(),subject=new T.Vector3();
  function watch(camera,dt,snap=false){
    const a=focus;if(!a)return;
    const name=panorama?'Grazing herd · '+a.group.members.length:activity(a);
    if(readout!==name||snap){
      el('behavior').textContent=name;readout=name;
    }
    const [span,rise]=framing[a.species];
    const reach=a.scale*a.spec.reach;
    const view=a.state==='chase'||a.state==='flee'||a.state==='hunt';
    const dist=span*max(.8,a.scale)*(view?1.69:1);
    const eating=a.state==='drink'||a.state==='forage';
    const localY=a.y+a.spec.body*a.scale*(eating?.7:a.state==='rest'?.55:1);
    subject.set(a.x+sin(a.yaw)*reach*.12,localY,a.z+cos(a.yaw)*reach*.12);
    function frame(angle){
      const x=a.x+dist*sin(angle),z=a.z+dist*cos(angle);
      watchPoint.set(x,max(ground(x,z)+rise*.48,a.y+rise*(view?1.63:1)),z);
      let penalty=0;
      for(let i=1;i<=8;i++){
        const t=i/8,u=a.x+(x-a.x)*t,v=a.z+(z-a.z)*t;
        const h=localY+(watchPoint.y-localY)*t;
        const clearance=h-max(0,ground(u,v));
        if(clearance<.085)penalty+=7;
        if(clearance>0&&clearance<4&&ground(u,v)>.04&&!nav.open(u,v,.14))penalty+=1;
      }
      return penalty;
    }
    retry-=dt;
    if(snap||retry<=0){
      retry=.35;
      const facing=a.yaw+(a.id%2?-1.24:1.24);
      let best=frame(followAngle);
      if(snap||best>1||a.elapsed>.45&&cos(followAngle-a.yaw)<-.26){
        best=Infinity;
        for(const delta of [0,2.48,-2.48,.42,-.42,.89,-.89,PI]){
          const angle=facing+delta;
          const cost=frame(angle)+abs(cos(angle-a.yaw)-.32)+(snap?0:.7*(1-cos(angle-followAngle)));
          if(cost<best){best=cost;aim=angle;}
        }
      }
    }
    const delta=aim-followAngle;
    followAngle=snap?aim:followAngle+atan2(sin(delta),cos(delta))*(1-Math.exp(-dt*3.9));
    frame(followAngle);
    // Keep both participants in frame until the fox closes the gap.
    if(a.quarry&&view&&!el('paths').checked){
      const b=a.quarry,dx=b.x-a.x,dz=b.z-a.z,d=sqrt(dx*dx+dz*dz);
      const join=T.MathUtils.smoothstep(d,2,8);
      if(join>0){
        const u=(a.x+b.x)*.5,v=(a.z+b.z)*.5;
        subject.lerp(new T.Vector3(u,(a.y+b.y)*.5+.25,v),join);
        const side=a.id%2?.56:-.56;
        const x=u+dz*side-dx*.39,z=v-dx*side-dz*.39;
        const above=max(a.y,b.y,ground(x,z),ground(u,v));
        watchPoint.lerp(new T.Vector3(x,above+1.27+d*.29,z),join);
      }
    }
    if(panorama){
      const home=a.range.home;
      const dx=a.species==='goat'?6:19,dz=a.species==='goat'?23:11;
      const u=home.x+dx,v=home.z+dz;
      watchPoint.set(u,max(home.y+5.9,ground(u,v)+2.4),v);
      subject.set(home.x,home.y+.68,home.z-1.7);
    }
    if(showcase){
      // A low, offset composition with the hill visible beyond the stag.
      // Track the body gently once it gets up to rejoin the herd.
      const heading=a.yaw-1.278,change=heading-hartView;
      hartView=snap?heading:hartView+atan2(sin(change),cos(change))*(1-Math.exp(-dt*1.28));
      // Pull back as the forelegs unfold. The highest antler tines need
      // extra space while the animal raises its head and turns uphill.
      const stand=a.state==='rest'?0:1;
      riseBlend=snap?stand:T.MathUtils.damp(riseBlend,stand,5.8,dt);
      const angle=hartView,d=(5.02+riseBlend*1.18)*max(1,1.095/camera.aspect);
      camera.userData.stagRange=d-.16;
      const x=a.x+d*sin(angle),z=a.z+d*cos(angle);
      watchPoint.set(x,max(ground(x,z)+.68,a.y+1.44+.26*riseBlend),z);
      const shift=1.105*min(1,camera.aspect/1.55);
      subject.set(a.x+cos(angle)*shift,a.y+1.034+.325*riseBlend,a.z-sin(angle)*shift);
    }
    if(el('paths').checked){
      // A little altitude makes the route around trunks legible.
      const h=panorama?25:10+span;
      watchPoint.set(subject.x+h*.37,subject.y+h,subject.z+h*.53);
    }
    camera.position.lerp(watchPoint,snap?1:1-Math.exp(-dt*10));
    const eye=camera.position;
    eye.y=max(eye.y,ground(eye.x,eye.z)+.21);
    camera.lookAt(subject);
  }
  function observe(camera,key,individual){
    const list=byType[key];
    panorama=!!individual?.panorama;showcase=!!individual?.showcase;
    const marker=life.records[(individual||life.samples[key]||list[0]).id];
    // Frame the destination before loading any tiles. A herd panorama
    // can be several dozen metres away from the animal used as its marker.
    focus=marker.live||{...marker,state:marker.drinking?'drink':'idle',...marker.saved};
    watch(camera,0,true);
    focus=life.visit(marker,camera.position);
    if(showcase&&!focus.gate&&!focus.path.length&&focus.speed<.1){
      focus.yaw=1.214;focus.state='rest';focus.duration=32;focus.elapsed=0;
      focus.food=null;focus.rested=life.time;
    }
    document.body.classList.add('observing');
    watch(camera,0,true);
  }
  function nextAnimal(camera){
    if(!focus)return;
    const list=byType[focus.species];
    observe(camera,focus.species,list[(list.indexOf(focus.record)+1)%list.length]);
  }
  // The deer under inspection keeps its sculpt, groom and articulated
  // resting pose on every preset. Share the remaining slots among nearby
  // deer, weighting height to avoid building a herd during an overflight.
  const closeDeer=new Set(),candidates=[];
  const deerSlots=[2,4,8],deerReach=[13,19,26];
  const direction=new T.Vector3(),offset=new T.Vector3();
  function selectDeer(camera,quality){
    closeDeer.clear();candidates.length=0;
    if(quality===3)return; // Cinematic already uses every full rig in range.
    if(focus?.species==='deer')closeDeer.add(focus);
    const limit=deerReach[quality],eye=camera.position;
    const diagonal=Math.tan(camera.fov*PI/360)*sqrt(1+camera.aspect**2);
    camera.getWorldDirection(direction);
    for(const a of animals){
      if(a===focus||a.species!=='deer')continue;
      // Retain a promoted deer for four extra metres. A challenger also
      // has to beat that margin to displace it from a full set of slots.
      const keep=models.get(a)?.detailed?4:0;
      const d2=sq(a,eye)+(1.75*(eye.y-a.y))**2;
      if(d2>=(limit+keep)**2)continue;
      // A doe just behind the lens should not take the place of one in
      // the shot. Penalize distance outside the view cone continuously.
      offset.set(a.x-eye.x,a.y+a.spec.body*a.scale-eye.y,a.z-eye.z);
      const depth=offset.dot(direction);
      const lateral=sqrt(max(0,offset.lengthSq()-depth*depth));
      const offscreen=max(0,lateral-diagonal*depth-1.4);
      candidates.push({a,score:sqrt(d2)-keep+offscreen*2.5});
    }
    candidates.sort((a,b)=>a.score-b.score);
    for(const {a} of candidates){
      if(closeDeer.size>=deerSlots[quality])break;
      closeDeer.add(a);
    }
  }
  // Keep the current skin visible until its replacement is ready. Re-read
  // demand every frame so a map jump cannot leave a stale queue behind.
  let pending=null,scheduled=false;
  function rig(a,radius,detailed){
    const previous=models.get(a);
    const model=makeBeast(a.species,a.seed,a.variant,detailed);
    if(previous)beastDispose(previous.root);
    model.detailed=detailed;
    model.radius=radius;model.root.scale.setScalar(a.scale);
    model.root.visible=false;models.set(a,model);scene.add(model.root);
  }
  function upgrade(){
    scheduled=false;
    if(!pending||!document.hasFocus()||document.hidden)return;
    const {a,radius,detailed}=pending;
    if(a.slot>=0&&models.get(a)?.detailed!==detailed)rig(a,radius,detailed);
    pending=null;
  }
  function update(camera,dt,hour,clock,quality,night,viewDt){
    cinematic=quality===3;
    camera.userData.meadowFocus=cinematic&&showcase&&!el('paths').checked;
    const fineFloor=land.fineHeight||ground;
    const eye=camera.position;
    life.update(dt,eye,hour,focus,showcase);
    if(focus)watch(camera,viewDt);
    const small=focus&&focus.spec.body<.42&&!el('paths').checked;
    foliageUniforms.animalEye.value.set(focus?.x||0,0,focus?.z||0,small?1:0);
    display.update(camera,focus);
    forage.update(camera,clock,min(quality,2),night);
    const factor=[.8,1,1.17,1.08][quality];
    selectDeer(camera,quality);
    for(const [a,m] of models){
      const deer=a.species==='deer';
      const far=sq(a,eye)+(a.y-eye.y)**2>(m.radius+15)**2;
      if(a.slot<0||(!deer&&m.detailed!==cinematic)||(far&&!(deer&&a===focus))){
        beastDispose(m.root);models.delete(a);
      }
    }
    pending=null;
    distant.begin();
    for(const a of animals){
      const model=models.get(a),detailed=cinematic||closeDeer.has(a);
      if(model?.detailed===detailed)continue;
      const radius=factor*(12+a.spec.body*39);
      const d2=sq(a,eye)+(a.y-eye.y)**2;
      const watched=a===focus&&(!panorama||a.species==='deer');
      const close=cinematic?d2<(a.species==='deer'?22:10)**2:
        detailed&&a===candidates[0]?.a&&d2<8**2;
      if(watched||close||(model&&!detailed))rig(a,radius,detailed);
      else if(d2<radius**2&&(!pending||detailed&&!pending.detailed||detailed===pending.detailed&&d2<pending.d2))
        pending={a,radius,d2,detailed};
    }
    if(pending&&!scheduled){
      scheduled=true;
      if(window.requestIdleCallback)window.requestIdleCallback(upgrade,{timeout:65});
      else setTimeout(upgrade,0);
    }
    for(const a of animals){
      const d2=sq(a,eye)+(a.y-eye.y)**2;
      const model=models.get(a);
      if(!model){
        const range=min(152,factor*(34+a.spec.body*132));
        if(d2<range**2)distant.add(a,clock);
        continue;
      }
      model.radius=factor*(12+a.spec.body*39);
      const root=model.root;
      // Never expose the inside of a skin during a cut to the meadow.
      if(showcase&&a!==focus&&sq(a,eye)<(a.scale*a.spec.reach*1.05)**2){
        root.visible=false;continue;
      }
      if(d2<42**2)shadow.add(a);
      root.visible=true;
      const l=a.spec.body*a.scale*.59,dx=sin(a.yaw)*l,dz=cos(a.yaw)*l;
      const forward=(ground(a.x+dx,a.z+dz)-ground(a.x-dx,a.z-dz))/(2*l);
      const across=(ground(a.x+dz,a.z-dx)-ground(a.x-dz,a.z+dx))/(2*l);
      const climb=min(1,a.climb*5);
      root.rotation.set(-Math.atan(forward)*(1-climb)-climb*PI*.5,a.yaw,Math.atan(across)*.72*(1-climb),'YXZ');
      const floor=model.detailed?fineFloor:ground;
      root.position.set(a.x,floor(a.x,a.z)+a.climb+.007,a.z);
      if(a===focus||d2<38**2||life.time-(model.last??-1)>.095){
        model.pose(a,life.time,model.last===undefined?(model.detailed?1:.3):life.time-model.last,model.detailed?floor:undefined);
        model.last=life.time;
      }
    }
    distant.finish();shadow.finish();
  }
  return {life,nav,habitat,update,observe,release,nextAnimal,selectEvent,byType,display,
    get focus(){return focus;},get showcase(){return showcase;},surfaceAt:forage.surfaceAt};
}
