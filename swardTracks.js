import * as T from 'three';

// A rolling, metre-anchored deformation map. Red and green are the push
// away from a hoof, blue the immediate load, alpha the longer-lived trail.
const N=320,scale=5,side=N/scale;
const surface=new Uint8Array(4*N*N);
const field=new T.DataTexture(surface,N,N);
field.minFilter=field.magFilter=T.LinearFilter;
export const traceUniforms={
  animalTracks:{value:field},
  trackFrame:{value:new T.Vector4(0,0,1/side,0)}
};
export const traceGLSL=`
uniform sampler2D animalTracks;
uniform vec4 trackFrame;
vec4 readTracks(vec2 p){
  vec2 uv=(p-trackFrame.xy)*trackFrame.z;
  if(trackFrame.w==0.||any(greaterThan(abs(uv-.5),vec2(.5))))return vec4(0.);
  vec4 load=texture2D(animalTracks,uv);
  float edge=1.-smoothstep(.415,.497,max(abs(uv.x-.5),abs(uv.y-.5)));
  return vec4((load.rg*255.-128.)/127.,load.ba)*edge;
}
`;
const {cos,sin,max,min,floor,ceil,round,abs}=Math;

export function createTracks(woodland){
  const stamps=new Map(),moved=new WeakMap(),frame=traceUniforms.trackFrame.value;
  let last=-1;
  function update(eye,t,active){
    if(!active){frame.w=0;return;}
    const x0=floor(eye.x/4)*4-side/2,z0=floor(eye.z/4)*4-side/2;
    if(frame.w&&last===t&&x0===frame.x&&z0===frame.y)return;
    frame.set(x0,z0,1/side,1);
    last=t;
    new Uint32Array(surface.buffer).fill(0x00008080);
    function mark(x,z,r,force,lasting,leanX=0,leanZ=0){
      const u=scale*(x-x0)-.5,v=scale*(z-z0)-.5,R=r*scale;
      for(let j=max(0,ceil(v-R));j<=min(N-1,floor(v+R));j++){
        for(let i=max(0,ceil(u-R));i<=min(N-1,floor(u+R));i++){
          const dx=(i-u)/R,dz=(j-v)/R;
          let m=1-dx*dx-dz*dz;
          if(m<=0)continue;
          m=m*m*(3-2*m);
          const k=4*(j*N+i),weight=m*force;
          if(weight*255>surface[k+2]){
            surface[k]=min(255,max(0,round(128+(dx*1.76+leanX)*weight*127)));
            surface[k+1]=min(255,max(0,round(128+(dz*1.76+leanZ)*weight*127)));
            surface[k+2]=round(weight*255);
          }
          if(lasting>0)surface[k+3]=max(surface[k+3],round(m*lasting*255));
        }
      }
    }
    for(const a of woodland.life.animals){
      if(abs(a.x-eye.x)>35||abs(a.z-eye.z)>35||a.climb>.24)continue;
      const scale=a.spec.space*a.scale,dx=sin(a.yaw),dz=cos(a.yaw);
      const resting=a.state==='rest';
      const r=.135+scale*(resting?.35:.286);
      for(const f of [-.31,0,.31])mark(a.x+dx*scale*f,a.z+dz*scale*f,r,resting?1:.85,0,dx*.27,dz*.27);
      const grazing=['graze','drink','forage'].includes(a.state);
      if(grazing){
        const l=a.spec.reach*a.scale*.875;
        mark(a.x+dx*l,a.z+dz*l,.12+scale*.2,.98,.48,dx*.6,dz*.6);
      }
      const prev=moved.get(a);
      if(!prev||t-prev.t>.12&&(abs(a.x-prev.x)+abs(a.z-prev.z)>.22||t-prev.t>2)){
        moved.set(a,{x:a.x,z:a.z,t});
        const push=(x,z,r,load)=>{
          const key=round(x*5)*32768+round(z*5);
          const old=stamps.get(key);
          const strength=min(.94,load+(old?old.strength*max(0,1-(t-old.t)/55):0));
          stamps.set(key,{x,z,r,strength,t});
        };
        if(grazing)push(a.x+dx*a.spec.reach*a.scale*.875,a.z+dz*a.spec.reach*a.scale*.875,r*.71,.59);
        if(resting)push(a.x,a.z,scale*.66,.8);
        else if(a.speed>.12)push(a.x,a.z,r*.85,.27);
      }
    }
    for(const [key,q] of stamps){
      const life=1-(t-q.t)/55;
      if(life<=0||life>1||stamps.size>11000){stamps.delete(key);continue;}
      if(abs(q.x-eye.x)<35&&abs(q.z-eye.z)<35)mark(q.x,q.z,q.r,0,q.strength*life);
    }
    field.needsUpdate=true;
  }
  return update;
}
