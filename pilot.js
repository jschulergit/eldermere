import * as T from 'three';
import {townStops,bridgeStops,merchantMap,overBridge,visitView} from './atlas.js';
import {animalStops} from './wildwood.js';
import {eyeHeight} from './personalSpace.js';
const V=T.Vector3,el=id=>document.getElementById(id),clamp=T.MathUtils.clamp;
const boostFactor=4;
const landmarks=[
  ['Crown Vale',[69,81,261],[-18,46,-32],[.535,.675]],
  ['Stonebridge',[22,8.7,52],[-106,31,3],[.351,.534]],
  ['Millfields',[138,0,16],[179,36,-27],[.65,.435]],
  ['Mirror Lake',[36,13,-316],[-134,81,-496],[.459,.30]],
  ['The Watchtower',[363,89,199],[302,58,135],[.791,.586]],
  ['Eldermere',[15,2060,1145],[0,10,236],[.491,.862]],
  ['The Priory',[-153.71,7.22,33.55],[-154.31,10.45,15.8]],
  ['Great Hall',[-135,53.03,-99.5],[-135,54.3,-110.7]],
  ['River Landing',[-7,1.9,107],[-6,1,23]],
  ['Oak Grove',[118.94,28.22,8.39],[120.86,28.55,6.02]]
];
const flora=[
  ['Wildflowers',[136,27.74,15],[170,33,-23],null,'flowers'],
  ['Lily Bank',[-8.83,.99,104.1],[-14.11,.32,99.8],null,'lilies'],
  ['Rose Walk',[-142.35,6.68,39.53],[-142.35,6.41,24],null,'roses'],
  ['Orchard',[-143,7.18,91.42],[-149,7.5,83],null,'orchard'],
  ['Fallen Oak',[117.8,27.64,8.78],[116.9,27.11,6.26],null,'woodland'],
  ['Ivy Tower',[320,53.6,161],[312,57,145],null,'ivy'],
  ['Heather Ridge',[309,76.6,-390],[-135,32,-105],null,'heather'],
  ['Thrift Point',[198,8.86,918],[176,4,931],null,'coast'],
  ['Meadow Pond',[388.93,42.95,-127.54],[386.25,40.65,-120],null,'pond'],
  ['Deer Pond',[-196.13,32.07,780.87],[-197.5,28.93,788.75],null,'deerpond'],
  ['River Pine',[-125.13,51.59,-53.39],[-124.62,51.44,-52.21],null,'riverpine'],
  ['Roadside',[-362.23,24.96,140],[-362.48,23.25,137.6],null,'roadside'],
  ['Fireweed',[551.95,0,810.94],[550.95,43.13,811.60],null,'fireweed',{lens:44,rise:.78}],
  ['Bilberry Wood',[367.45,0,1.42],[366.45,46.71,2.08],null,'bilberry',{lens:44,rise:.78}]
];
const village=[
  ['Stone Lane',[-115.3,6.28,40.08],[-118.8,6.03,34.25],null,'walls'],
  ['Flower Boxes',[-86.93,6.53,24.32],[-85.04,6.59,21.47],null,'windows'],
  ['Kitchen Beds',[-121.12,6.72,35.11],[-121.5,5.83,26],null,'vegetables'],
  ['Grain Fields',[126.5,26.1,-23.75],[170,34.6,-23],null,'grain'],
  ['Grape Walk',[-121.27,6.47,45.74],[-121.27,6.95,33],null,'grapes'],
  ['Priory Roses',[-153.37,6.62,45.43],[-153.68,8.73,35.6],null,'rosarium'],
  ['Bridge Lantern',[14.28,10.11,60.94],[15.34,8.93,57.25],null,'lantern'],
  ['Harbour Lights',[43.3,4.37,128.8],[25.6,5.72,118.6],null,'sailboat'],
  ['Bridge Paving',[5,10.48,53.7],[-.65,6.18,52.55],null,'paving'],
  ['Lantern Walk',[19.32,10.48,54.05],[14.15,7.51,55.66],null,'lamplit'],
  ['Salt Lights',[-63,12,1040],[163,10,995],null,'saltlights'],
  ['River Bend',[15,3.5,-243],[-101,-19.45,55],null,'riverbend'],
  ['Castle Shore',[-27,24,-395],[-135,30,-105],null,'castleshore']
];
const places=[...landmarks,...flora,...village],spots=[...places,...townStops,...bridgeStops,...animalStops];
// Landmarks keep their numeric hotkeys. These stable slugs distinguish
// the Stonebridge overlook from the bridge walk and the two pond views.
const landmarkIds=['','overlook','millfields','mirrorlake','watchtower','island','priory','hall','landing','grove'];
const viewId=i=>spots[i][4]??landmarkIds[i];
const route=[
[69,81,261,-18,46,-32],[32,57,231,-65,33,-22],[-4,33,172,-49,22,-13],[5,21,106,-36,16,-50],[-5,20,29,-91,36,-97],[-12,47,-46,-130,68,-96],[-51,76,-129,-130,78,-117],[-101,90,-201,-124,70,-89],[-208,127,-213,-25,42,-109],[-278,154,-301,62,61,-334],[-218,129,-443,11,37,-491],[-69,49,-478,168,36,-390],[62,28,-406,118,35,-244],[112,47,-285,156,58,-101],[185,101,-151,166,54,-3],[243,79,-39,146,34,17],[252,76,51,102,26,11],[196,71,136,34,22,51],[113,65,205,-41,32,27]
];
const line=ix=>new T.CatmullRomCurve3(route.map(r=>new V(...r.slice(ix,ix+3))),true);
const posPath=line(0),lookPath=line(3);
export function pilot(canvas,camera,land,refresh,time,woodland){
  const panel=el('panel'),hud=el('hud'),fov=el('fov'),speed=el('speed');
  let index=0,dragPointer=null,fastForward=false,tour=false,at=0,timeout,heading=0,free=false,lastSegment=-1;
  const keys=new Set(),velocity=new V(),target=new V(),dir=new V(),right=new V(),look=new V(),axis=new V(0,1,0),cameraUp=new V();
  camera.rotation.order='YXZ';
  const labels=['N','NE','E','SE','S','SW','W','NW'];
  for(let i=-60;i<=60;i++){
    const div=document.createElement('div');div.style.left=i*14+'px';
    if(i%9===0)div.innerHTML='<b>'+labels[(i/9+8)%8]+'</b>';
    el('ruler').append(div);
  }
  function note(s){clearTimeout(timeout);el('note').textContent=s;el('note').style.opacity=1;timeout=setTimeout(()=>el('note').style.opacity=0,1400);}
  function name(){
    const overKeep=at*route.length>=4&&at*route.length<9;
    el('place').textContent=free?'Free flight':overKeep?'High Keep':woodland.showcase&&collection()===animalStops?'Deer Pond':spots[index][0];
    const group=collection(),label=group===animalStops?'Wildlife':group===townStops?el('townAngle').selectedOptions[0].text:group===bridgeStops?el('bridgeAngle').selectedOptions[0].text:index===6||index===7?'Interior':'Viewpoint';
    el('eyebrow').textContent=tour?'Guided flight':at?'Flight paused':free?'Eldermere':label+'  ·  '+String(group.indexOf(spots[index])+1).padStart(2,'0')+' / '+group.length;
  }
  function setTour(active){
    tour=active;velocity.setScalar(0);name();
    el('tour').querySelector('span').textContent=active?'Pause flight':'Guided flight';
    el('tour').querySelector('use').setAttribute('href',active?'#pause':'#play');
  }
  function manual(){
    if(woodland.focus)woodland.release();
    if(tour)setTour(false);
    at=0;
    if(!free){free=true;markPortrait(false);name();}
  }
  function collection(){
    return townStops.includes(spots[index])?townStops:bridgeStops.includes(spots[index])?bridgeStops:animalStops.includes(spots[index])?animalStops:places;
  }
  function adjacent(delta){
    const group=collection(),i=group.indexOf(spots[index]);
    jump(spots.indexOf(group[(i+group.length+delta)%group.length]));
  }
  let lens=null,portraitFov=null;
  function portraitLens(angle){
    if(lens===null)lens=fov.value;
    portraitFov=String(angle);
    fov.value=angle;fov.oninput();
  }
  function markPortrait(active,next=''){
    el('stagView').setAttribute('aria-pressed',String(active));
    if(!initialized)return;
    const url=new URL(location.href);
    url.hash=active?'showcase':next||'';
    if(url.hash!==location.hash)try{history.replaceState(history.state,'',url);}catch{}
  }
  function normalLens(){
    if(lens===null)return;
    if(fov.value===portraitFov){fov.value=lens;fov.oninput();}
    lens=portraitFov=null;
  }
  function seeStag(){
    jump(spots.indexOf(animalStops[0]),woodland.selectEvent('showcase'));
  }
  function jump(n,individual,slug){
    if(individual?.showcase){
      if(el('paths').checked)woodland.display.setVisible(false);
      portraitLens(35);
      if(el('quality').value!=='3'&&(initialized||!explicitQuality)){
        el('quality').value='3';
        el('quality').onchange?.();
      }
      if(el('loading')===null&&!el('autoTime').checked)time.afternoon();
    }else if(animalStops.includes(spots[n])&&!individual?.panorama&&el('animalAngle').value==='portrait'){
      portraitLens(39);
    }else normalLens();
    index=(n+spots.length)%spots.length;
    markPortrait(!!individual?.showcase,slug??(individual?.panorama?
      (individual.species==='goat'?'herd':'stags'):viewId(index)));
    free=false;at=0;setTour(false);
    if(collection()===animalStops){
      woodland.observe(camera,spots[index][4],individual);name();
      refresh();return;
    }
    woodland.release();
    const [p,focus]=visitView(spots[index]);
    camera.position.fromArray(p);
    const view=spots[index][5];
    if(view?.lens)portraitLens(view.lens);
    if(!p[1])camera.position.y=land.heightAt(p[0],p[2])+(view?.rise??1.9);
    // Face east from beneath the old oak when visiting the meadow at dawn.
    if(spots[index][4]==='flowers' && time.sample()>=6 && time.sample()<10){
      camera.position.set(116.82,land.heightAt(116.82,10.4)+1.23,10.4);
      camera.lookAt(131,31,5.5);
    }else camera.lookAt(...focus);
    refresh();
  }
  const fly=()=>{
    if(!tour){free=false;if(!at){jump(0);}setTour(true);}
    else setTour(false);
  };
  function close(){panel.close();canvas.focus();}
  function open(section){
    clearInput();
    for(const s of panel.querySelectorAll('section'))s.hidden=s.id!==section;
    if(section==='atlas'){
      showLayer(spots[index]);
      const x=clamp(camera.position.x/2560+.5,.01,.99),y=clamp(camera.position.z/2560+.5,.01,.99);
      el('here').style.cssText='left:'+x*100+'%;top:'+y*100+'%;transform:translate(-50%,-50%) rotate('+heading+'deg)';
    }
    panel.showModal();
  }
  function fullscreen(){
    if(document.fullscreenElement)document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(()=>note('Fullscreen unavailable'));
  }
  for(const b of document.querySelectorAll('[data-panel]'))b.onclick=()=>open(b.dataset.panel);
  el('close').onclick=close;panel.onclick=e=>{if(e.target===panel){const b=panel.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close();}};
  el('fullscreen').onclick=fullscreen;
  el('timeToggle').onclick=()=>note(time.toggleTime());
  el('cycleToggle').onclick=()=>note(time.toggleAuto());
  el('stagView').onclick=()=>{seeStag();canvas.focus();};
  el('tour').onclick=fly;el('prev').onclick=()=>adjacent(-1);el('next').onclick=()=>adjacent(1);
  const showLayer=merchantMap((spot,animal)=>{jump(spots.indexOf(spot),animal);close();},woodland,animalStops);
  el('animalAngle').onchange=()=>{
    if(!woodland.focus||woodland.showcase||woodland.panorama)return;
    if(el('animalAngle').value==='portrait')portraitLens(39);else normalLens();
    refresh();
  };
  places.forEach(([title,p,f,xy,slug],i)=>{
    const b=document.createElement('button');
    b.textContent=xy||slug?title:((i+1)%10)+'  ·  '+title;
    if(xy){
      b.className='landmark';
      b.style.left=100*xy[0]+'%';b.style.top=100*xy[1]+'%';
      const x=500+p[0]*1000/2560,y=500+p[2]*1000/2560;
      el('pins').insertAdjacentHTML('beforeend','<line x1="'+x+'" y1="'+y+'" x2="'+xy[0]*1000+'" y2="'+xy[1]*1000+'"/><circle cx="'+x+'" cy="'+y+'" r="6.5"/>');
    }
    if(slug==='deerpond')b.title='View the herd from the opposite bank. Press C for the stag close-up.';
    b.onclick=e=>{e.stopPropagation();jump(i);close();};
    const group=xy?'chart':!slug?'closeups':village.includes(spots[i])?'villageViews':'plantViews';
    el(group).append(b);
  });
  el('chart').onclick=e=>{
    const b=e.currentTarget.getBoundingClientRect(),x=(e.clientX-b.left)/b.width*2560-1280,z=(e.clientY-b.top)/b.height*2560-1280;
    manual();velocity.setScalar(0);
    camera.position.set(x,Math.max(0,land.heightAt(x,z))+74,z);
    camera.lookAt(x*.7,land.heightAt(x,z)+12,z-164);
    refresh();close();
  };
  speed.oninput=()=>el('speedValue').textContent=speed.value+' m/s';
  fov.oninput=()=>{camera.fov=+fov.value;camera.updateProjectionMatrix();el('fovValue').textContent=fov.value+'°';refresh();};
  el('tipsToggle').onchange=()=>document.querySelector('.tips').style.display=el('tipsToggle').checked?'':'none';
  el('reset').onclick=()=>{
    speed.value=24;speed.oninput();fov.value=58;fov.oninput();el('animate').checked=el('tipsToggle').checked=true;
    el('tipsToggle').onchange();time.reset();
    el('quality').value='auto';el('quality').onchange();
  };
  const rotations=(x,y)=>{
    camera.rotation.y+=x;camera.rotation.x=clamp(camera.rotation.x+y,-1.54,1.54);camera.rotation.z=0;
  };
  let mx,my;
  // Pointer events report a second button press or release as a move during a drag.
  function readButtons(e){
    fastForward=e.pointerType==='mouse'&&(e.buttons&2)!==0;
  }
  function endDrag(){dragPointer=null;fastForward=false;}
  canvas.onpointerdown=e=>{
    if(dragPointer!==null)return;
    canvas.focus();canvas.setPointerCapture(e.pointerId);dragPointer=e.pointerId;
    mx=e.clientX;my=e.clientY;readButtons(e);
    if(fastForward)manual();
  };
  canvas.onpointermove=e=>{
    if(dragPointer!==e.pointerId)return;
    readButtons(e);
    manual();const f=camera.fov*.000048;rotations((mx-e.clientX)*f,(my-e.clientY)*f);mx=e.clientX;my=e.clientY;
  };
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
    if(dragPointer===e.pointerId)endDrag();
  };
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onwheel=e=>{e.preventDefault();speed.value=clamp(Math.round((+speed.value)*Math.pow(1.17,-Math.sign(e.deltaY))),3,90);speed.oninput();note('Flight speed  ·  '+speed.value+' m/s');};
  const codes=['KeyW','KeyS','KeyA','KeyD','KeyE','KeyQ','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  window.addEventListener('keydown',e=>{
    if(panel.open){
      if((e.code==='KeyM'&&!el('atlas').hidden)||e.code==='Slash')close();
      return;
    }
    if(e.metaKey||e.altKey||e.ctrlKey)return;
    if(codes.includes(e.code))e.preventDefault();
    if(e.repeat)return;
    keys.add(e.code);
    if(codes.includes(e.code))manual();
    if(e.code==='KeyH')hud.classList.toggle('off');
    if(e.code==='KeyM')open('atlas');
    if(e.code==='KeyN')note(time.toggleTime());
    if(e.code==='KeyT')note(time.toggleAuto());
    if(e.code==='KeyP')woodland.display.toggle();
    if(e.code==='KeyC')seeStag();
    if(e.code==='KeyV'){
      if(woodland.focus){
        if(el('animalAngle').value==='portrait')portraitLens(39);else normalLens();
        woodland.nextAnimal(camera);markPortrait(false,spots[index][4]);name();refresh();
      }
      else jump(spots.indexOf(animalStops[0]));
    }
    if(e.code==='Slash')open('controls');
    if(e.code==='KeyF')fullscreen();
    if(e.code==='KeyG')fly();
    if(e.code==='Escape'){
      clearInput();lastSegment=-1;
      jump(0);hud.classList.remove('off');
    }
    if(/^Digit[0-9]$/.test(e.code))jump((+e.code[5]||10)-1);
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  function clearInput(){endDrag();keys.clear();velocity.setScalar(0);}
  let initialized=false;
  const params=new URLSearchParams(location.search);
  const explicitQuality=['auto','0','1','2','3'].includes(params.get('quality'));
  if(params.has('wide'))el('animalAngle').value='wide';
  const hash=location.hash.slice(1);
  const subject=['waterhole','berries','pursuit','herd','stags','showcase'].includes(hash)?woodland.selectEvent(hash):null;
  const findView=slug=>spots.findIndex((_,i)=>viewId(i)===slug);
  const start=Math.max(0,findView(subject?.species||hash));
  jump(start,subject);
  window.addEventListener('hashchange',()=>{
    const slug=location.hash.slice(1);
    const event=['waterhole','berries','pursuit','herd','stags','showcase'].includes(slug)?woodland.selectEvent(slug):null;
    const slot=slug?findView(event?.species||slug):0;
    if(slot>=0){if(panel.open)close();jump(slot,event,slug);}
  });
  const key=k=>Number(keys.has(k));
  const flightStart=new V();
  function step(dt){
    if(panel.open)return;
    const p=camera.position;
    if(tour){
      at=(at+dt/108)%1;
      const segment=Math.floor(at*route.length);
      if(segment!==lastSegment){
        lastSegment=segment;
        index=[0,0,0,1,1,1,1,1,1,3,3,3,3,3,2,2,2,0,0][segment];
        name();
      }
      posPath.getPoint(at,p);lookPath.getPoint(at,look);
      p.y=Math.max(p.y,land.heightAt(p.x,p.z)+20);camera.lookAt(look);
    }else if(!woodland.focus){
      // Capture only manual travel. Jumping to a viewpoint must not
      // register collisions with animals along the way.
      flightStart.copy(p);
      // Sample the ground and narrow bridge decks even during slow frames.
      const steps=Math.max(1,Math.ceil(dt*60));
      for(let i=0;i<steps;i++)move(dt/steps,p);
    }
    heading=T.MathUtils.euclideanModulo(-camera.rotation.y*180/Math.PI+180,360)-180;
    el('ruler').style.transform='translate3d('+(-heading*2.8).toFixed(2)+'px,0,0)';
    if(!tour&&!woodland.focus)return flightStart;
  }
  function move(dt,p){
    rotations(dt*1.2*(key('ArrowLeft')-key('ArrowRight')),dt*(key('ArrowUp')-key('ArrowDown')));
    camera.getWorldDirection(dir);right.crossVectors(dir,axis).normalize();
    const boost=key('ShiftLeft')||key('ShiftRight');
    const gain=boost?boostFactor:key('KeyZ') ? .22 : 1;
    const nave=Math.max(Math.abs(p.x+154-.034*(p.z-25))-6.6,Math.abs(p.z-25)-12,p.y-16);
    const hall=Math.max(Math.abs(p.x+135)-9,Math.abs(p.z+105.5)-8,p.y-64);
    const grove=index===9?Math.hypot(p.x-119.78,p.z-6.24,Math.max(0,p.y-48))-6:Infinity;
    const roomWeight=boost?0:1-T.MathUtils.smoothstep(Math.min(nave,hall,grove),0,5);
    const cruise=T.MathUtils.lerp(+speed.value,Math.min(2.8,+speed.value),roomWeight);
    target.copy(dir).multiplyScalar(key('KeyW')-key('KeyS')).addScaledVector(right,key('KeyD')-key('KeyA'));
    // Space follows the top of the frame. Q and E stay world vertical.
    if(key('Space'))target.add(cameraUp.copy(axis).applyQuaternion(camera.quaternion));
    target.y+=key('KeyE')-key('KeyQ');
    if(fastForward){
      // Keep only keyboard momentum when the button is released.
      velocity.copy(target).normalize().multiplyScalar(cruise*gain);
      if(!key('KeyW'))target.add(dir);
      p.addScaledVector(target.normalize(),+speed.max*boostFactor*dt);
    }else{
      target.normalize().multiplyScalar(cruise*gain);
      // Integrate the exponential velocity curve over the whole interval.
      const rate=9.2+6*roomWeight,blend=-Math.expm1(-dt*rate);
      p.addScaledVector(velocity,blend/rate).addScaledVector(target,dt-blend/rate);
      velocity.lerp(target,blend);
    }
    p.x=clamp(p.x,-2250,2250);p.z=clamp(p.z,-2250,2250);
    let floor=Math.max(land.pondLevelAt(p.x,p.z),land.heightAt(p.x,p.z))+eyeHeight;
    if(nave<=0)floor=Math.max(floor,6.57+.5*T.MathUtils.smoothstep(21-p.z,0,1.5));
    if(hall<=0)floor=Math.max(floor,52.38+.54*T.MathUtils.smoothstep(-107-p.z,0,1.5));
    if(Math.abs(p.z-53)<4.8&&p.x>-49&&p.x<47&&p.y>4.5)floor=Math.max(floor,7.42-.0005*p.x*p.x);
    p.y=clamp(p.y,overBridge(p,floor),2470);
  }
  // The renderer switch reloads the document. Hold a free-flight pose only
  // across that reload. Ordinary reloads and Escape use the named view.
  function saveView(url){
    url.searchParams.delete('flight');
    if(free){
      url.hash='';
      url.searchParams.set('flight',[...camera.position.toArray(),camera.rotation.x,camera.rotation.y,camera.fov].join(','));
    }
    for(const [key,active] of [['wide',el('animalAngle').value==='wide'],
      ['above',el(collection()===bridgeStops?'bridgeAngle':'townAngle').value==='above'],
      ['yard',collection()===townStops&&el('townAngle').value==='yard']]){
      if(active)url.searchParams.set(key,'');else url.searchParams.delete(key);
    }
  }
  function restore(){
    jump(start,subject);
    initialized=true;
    if(!params.has('flight'))return;
    const url=new URL(location.href);
    url.searchParams.delete('flight');
    try{history.replaceState(history.state,'',url);}catch{}
    const pose=params.get('flight').split(',').map(Number);
    if(hash||pose.length!==6||!pose.every(Number.isFinite))return;
    const [x,y,z,pitch,yaw,angle]=pose;
    if(Math.abs(x)>2250||Math.abs(z)>2250||y<0||y>2470||Math.abs(pitch)>Math.PI/2||angle<30||angle>90)return;
    manual();camera.position.set(x,y,z);camera.rotation.set(pitch,yaw,0);
    fov.value=angle;fov.oninput();
  }
  return {step,clearInput,saveView,alternate:()=>jump(start===9?0:9),restore};
}
