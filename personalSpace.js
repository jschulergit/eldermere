// Metres. Only a close, low free-flight camera is a disturbance. The
// observer follows without becoming a threat or changing an animal's plans.
const trigger=2.54,standOff=3.08,awareness=10;
const {sin,cos,sqrt,hypot,max,min,atan2,abs}=Math;
const level=(a,eye)=>eye&&abs(eye.y-a.y-a.spec.body)<3.1;

// Test the actual swept segment. An endpoint alone cannot tell whether
// the path to it passes through the viewer on its way to the far side.
function inward(p,q,eye){
  const x=p.x-eye.x,z=p.z-eye.z,u=q.x-p.x,v=q.z-p.z;
  const dot=x*u+z*v;
  if(dot>=-1e-8)return false;
  const t=min(1,-dot/(u*u+v*v));
  return (x+t*u)**2+(z+t*v)**2<awareness**2;
}
export function approaches(a,path,eye){
  if(!level(a,eye))return false;
  let previous=a;
  for(const target of path){
    if(inward(previous,target,eye))return true;
    previous=target;
  }
  return false;
}
export function blockedStep(a,eye){
  return level(a,eye)&&a.index<a.path.length&&inward(a,a.path[a.index],eye);
}
function spurClear(nav,p,q){
  const n=Math.ceil(hypot(p.x-q.x,p.z-q.z)/.12);
  for(let i=1;i<=n;i++){
    if(!nav.open(p.x+(q.x-p.x)*i/n,p.z+(q.z-p.z)*i/n,.016))return false;
  }
  return true;
}

// Use a fractional waypoint instead of rounding a short retreat to a whole
// grid cell. Try the shortest outward line first, then skim along obstacles.
function escapePoint(nav,a,eye){
  const dx=a.x-eye.x,dz=a.z-eye.z,start=hypot(dx,dz);
  const away=start<.001?a.yaw:atan2(dx,dz);
  let best=null,score=start;
  for(let i=0;i<=24;i++){
    const angle=away+Math.ceil(i/2)*(i%2?-1:1)*Math.PI/24;
    const u=sin(angle),v=cos(angle),projection=dx*u+dz*v;
    const d=sqrt(max(0,standOff**2-start**2+projection**2))-projection;
    const p={x:a.x+d*u,z:a.z+d*v};
    if(!a.gate&&nav.clearLine(a.x,a.z,p.x,p.z))return p;
    if(a.gate&&spurClear(nav,a,p)){
      if(nav.region[nav.cell(p.x,p.z)]===a.range.component)return p;
      if(spurClear(nav,p,a.gate))return {...p,gate:a.gate};
    }
    // A tight corner can require a second, short leg. Never cross a
    // blocked square just because the direct line to safety is closed.
    if(!a.gate)for(let s=d-.12;s>.09;s-=.18){
      const x=a.x+u*s,z=a.z+v*s;
      const dist=hypot(x-eye.x,z-eye.z);
      if(dist<=score+.05)break;
      if(nav.clearLine(a.x,a.z,x,z)){best={x,z};score=dist;break;}
    }
  }
  return best;
}

export function viewerResponse(nav,a,eye,now,stop,stats){
  if(!level(a,eye)){
    if(a.retreat){a.retreat=false;stop(a,'alert',2);}
    return false;
  }
  const d=hypot(a.x-eye.x,a.z-eye.z);
  if(a.retreat){
    if(d>=standOff-.002||a.state!=='flee'){
      stop(a,'alert',3.4);a.retreat=false;
    }else if(!blockedStep(a,eye)&&a.index<a.path.length){
      const p=a.path[a.index];
      if(abs(hypot(p.x-eye.x,p.z-eye.z)-standOff)<.055)return true;
    }
  }
  if(d<trigger||a.retreat){
    if(a.climb>.01){a.duration=max(a.duration,2);return true;}
    a.quarry=null;a.panic=0;a.cool=now+4;
    if(now<a.trappedUntil)return true;
    const p=escapePoint(nav,a,eye);
    if(!p){
      stop(a,'alert',1);a.trappedUntil=now+.25;a.retreat=false;
      return true;
    }
    if(!a.retreat){stats.startles++;a.speed=0;}
    a.retreat=true;a.food=null;a.state='flee';a.duration=Infinity;a.elapsed=0;
    a.path=[p];a.index=0;a.goal={dest:p,action:'alert',seconds:4.5};
    return true;
  }
  if(blockedStep(a,eye)){
    a.quarry=null;a.cool=now+2;
    stop(a,'alert',1.1);
    return true;
  }
  return false;
}
