import * as T from 'three';

const limit=900, motes=180;
const {cos,sin,max,min,hypot}=Math;
function dustCloud(scene){
  const p=new T.BufferAttribute(new Float32Array(motes*3),3),times=new T.BufferAttribute(new Float32Array(motes*2).fill(-20),2);
  const g=new T.BufferGeometry();
  g.setAttribute('position',p);g.setAttribute('born',times);
  const uniforms={clock:{value:0},sun:{value:1}};
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      attribute vec2 born;
      uniform float clock,sun;
      varying float strength;
      void main(){
        float age=clock-born.x;
        float t=clamp(age/1.75,0.,1.);
        float f=born.y;
        vec3 pos=position+vec3((.21+.24*f)*age,.24*sqrt(max(0.,age))+.135*t*f,.21*f*age);
        vec4 view=modelViewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((25.+204.*t)/max(1.,-view.z),2.,144.);
        strength=sun*(.11+.06*f)*(1.-t)*(1.-t)*smoothstep(0.,.045,t);
      }`,fragmentShader:`
      varying float strength;
      void main(){
        vec2 p=gl_PointCoord-.5;
        float falloff=1.-smoothstep(.03,.5,length(p));
        gl_FragColor=vec4(.56,.38,.174,strength*falloff*falloff);
      }`});
  const obj=new T.Points(g,mat);
  obj.name='Hoof dust';obj.frustumCulled=false;scene.add(obj);
  let next=0,last=-100;
  return {emit(x,y,z,t,j){
    p.setXYZ(next,x,y,z);times.setXY(next,t,sin(j*748.123));next=(next+1)%motes;
    last=t;p.needsUpdate=times.needsUpdate=true;
  },update(t,day,on){
    uniforms.clock.value=t;uniforms.sun.value=day;
    obj.visible=on&&t-last<1.75;
  }};
}

// Temporary imprints persist after their owner leaves, fading gradually.
// Hoof halves, dewclaws and rounded pads are pressed along the travel axis.
export function tracks(scene,land,woodland){
  const geo=new T.InstancedBufferGeometry(),stamp=new T.PlaneGeometry(1,1);
  geo.copy(stamp);geo.instanceCount=0;
  const foot=new T.InstancedBufferAttribute(new Float32Array(limit*4),4);
  const normal=new T.InstancedBufferAttribute(new Float32Array(limit*4),4);
  geo.setAttribute('foot',foot);geo.setAttribute('slopeAge',normal);
  const uniforms={clock:{value:0},day:{value:1}};
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      attribute vec4 foot,slopeAge;
      uniform float clock;
      varying vec3 trackUV;
      varying float amount;
      void main(){
        vec2 along=vec2(sin(foot.w),cos(foot.w));
        vec2 uvp=position.xy;
        vec2 d=abs(slopeAge.w)*(uvp.y*along+vec2(-along.y,along.x)*uvp.x);
        vec3 world=foot.xyz+vec3(d.x,dot(slopeAge.xy,d)+.009,d.y);
        float dist=distance(cameraPosition,world);
        trackUV=vec3(uvp,slopeAge.w);
        amount=(1.-smoothstep(14.,26.,dist))*(1.-smoothstep(45.,85.,clock-slopeAge.z));
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,fragmentShader:`
      varying vec3 trackUV;
      varying float amount;
      uniform float day;
      void main(){
        vec2 p=trackUV.xy;
        float r;
        if(trackUV.z>0.){
          p.x=abs(p.x)-.116+.087*p.y;
          r=length(p*vec2(2.4,1.));
          r=min(r,length((p-vec2(.014,-.353))*vec2(6.,5.)));
        }else{
          r=length((p+vec2(.0,.1))*vec2(1.,1.36));
          float x=abs(p.x);
          vec2 toe=vec2(min(abs(x-.102),abs(x-.29)),p.y-.224+x*.28);
          r=min(r,length(toe*vec2(3.,2.6)));
        }
        float inside=1.-smoothstep(.254,.33,r);
        gl_FragColor=vec4(mix(vec3(.193,.118,.049),vec3(.023,.011,.006),inside)*day,
          amount*(1.-smoothstep(.32,.37,r))*(.43+inside*.15));
      }`});
  const marks=new T.Mesh(geo,mat);marks.name='Tracks • deer, cloven hooves and paws';
  marks.frustumCulled=false;scene.add(marks);
  const last=new WeakMap(),dust=dustCloud(scene);
  let count=0,cursor=0;
  const floor=land.fineHeight||land.heightAt;
  return (camera,t,night,active)=>{
    const day=.053+.947*(1.-night);
    marks.visible=active&&count!==0;uniforms.clock.value=t;uniforms.day.value=day;
    dust.update(t,day,active);
    if(!active)return;
    const eye=camera.position;
    let changed=false;
    for(const a of woodland.life.animals){
      if(a.speed<.32||a.climb>.01||Math.abs(a.x-eye.x)>27||Math.abs(a.z-eye.z)>27)continue;
      const previous=last.get(a);
      const size=a.scale*a.spec.body;
      if(previous&&hypot(a.x-previous.x,a.z-previous.z)<max(.13,size*(a.speed>3?.78:.45)))continue;
      const k=1+(previous?.i||0),s=k%2===1?-1:1,dx=sin(a.yaw),dz=cos(a.yaw);
      last.set(a,{x:a.x,z:a.z,i:k});
      const x=a.x+s*dz*size*.125,z=a.z-s*dx*size*.125,y=floor(x,z);
      if(y<land.pondLevelAt(x,z)+.016)continue;
      const paw=a.species==='fox'||a.species==='rabbit'||a.species==='squirrel';
      foot.setXYZW(cursor,x,y,z,a.yaw);
      normal.setXYZW(cursor,(floor(x+.05,z)-floor(x-.05,z))*10,(floor(x,z+.05)-floor(x,z-.05))*10,t,(paw?-1:1)*max(.056,size*.187));
      cursor=(cursor+1)%limit;count=min(count+1,limit);changed=true;
      if(a.speed>2.35&&y>1&&land.pondLevelAt(x,z)===0)
        for(let j=0;j<3;j++)dust.emit(x+sin(k+j)*.07,y+.078,z+cos(k+j)*.067,t,k+j);
    }
    if(changed){
      geo.instanceCount=count;foot.needsUpdate=normal.needsUpdate=true;
    }
  };
}
