import * as T from 'three';
import {pendingTexture} from './textures.js';
import {BuildingSurface,buildingGrain,boardUV} from './buildingSurfaces.js';
import {afterDark,lamps,lightField} from './lamps.js';

// The priory occupies the old church plot. Coordinates are metres in the nave,
// with the western portal at +Z. Geometry is collected by surface and precinct.
const pi=Math.PI,tau=2*pi,{sin,cos,abs,sqrt,hypot,min,max}=Math;
const mul=(u,k)=>[u[0]*k,u[1]*k,u[2]*k];
const plus=(u,v)=>[u[0]+v[0],u[1]+v[1],u[2]+v[2]];
const sub=(u,v)=>[u[0]-v[0],u[1]-v[1],u[2]-v[2]];
const cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
const unit=u=>mul(u,1/(hypot(...u)||1));
const axes=[-1,1];
const prioryYaw=.034;

function surfaces(time){
  const lib={},pending=[];
  const fine=buildingGrain('stone',pending),grain=buildingGrain('timber',pending);
  const textures=new Map([['stone-n',fine],['timber-n',grain]]);
  function tex(id,norm=false){
    const k=id+(norm?'-n':'');
    if(textures.has(k))return textures.get(k);
    const t=pendingTexture('priory/'+k+'.webp',{srgb:!norm,flipY:true,anisotropy:8},pending);
    textures.set(k,t);
    return t;
  }
  // The candles are in nave coordinates. Rotate the final mapped normal
  // into that frame and preserve a little warm bounce on the unlit side.
  const candleLight=`
    vec3 prioryDirection(vec3 v){
      const float c=${cos(prioryYaw)},s=${sin(prioryYaw)};
      return vec3(c*v.x-s*v.z,v.y,s*v.x+c*v.z);
    }
    float prioryPool(vec3 n,vec3 fromLight,float falloff){
      float r2=dot(fromLight,fromLight);
      float facing=max(0.,-dot(n,fromLight)*inversesqrt(r2+.006));
      return (.22+.94*facing)/(1.+r2*falloff);
    }
  `;
  const injection=`
    vec3 localP = prioryLocal;
    vec3 localN = prioryDirection(inverseTransformDirection(normal,viewMatrix));
    float interior = (1.-smoothstep(5.2,6.1,abs(localP.x)))*(1.-smoothstep(9.85,10.56,abs(localP.z)))*(1.-smoothstep(10.,15.,localP.y+abs(localP.x)*.51));
    vec3 pixelLight = vec3(.0);
    float aisleSide=localP.x<0.?-1.:1.;
    vec3 altarGlow = localP-vec3(aisleSide*1.9,2.6,-6.77);
    vec3 lamp = localP-(localP.z>-.7?vec3(0.,7.13,2.35):vec3(0.,10.35,-3.75));
    vec3 taper = vec3(localP.x-aisleSide*4.41,localP.y-3.83,mod(localP.z,4.16)-2.08);
    float flicker=1.+.026*sin(prioryClock*4.8+localP.z)+.011*sin(prioryClock*9.7+localP.y);
    float warmth=.82*prioryPool(localN,altarGlow,.62)+.71*prioryPool(localN,lamp,.36)+.79*prioryPool(localN,taper,1.64);
    pixelLight+=vec3(1.,.516,.147)*warmth*flicker*(1.+night*.65);
    pixelLight+=night*vec3(.12,.056,.021);
    float reflectedBlue=1.-smoothstep(0.,5.5,abs(localP.x)-.3+abs(localP.z+8.)*.43);
    pixelLight+=vec3(.095,.18,.38)*reflectedBlue*(1.-.56*night);
    float pool=exp(-abs(localP.y-.45)*.82)*smoothstep(-3.,2.5,localP.x);
    float projection=.5+.5*cos((localP.z+.48*localP.x)*4.7);
    float tracery=smoothstep(-.46,.52,cos((localP.z+.36*localP.x)*1.51))*(.51+.49*smoothstep(.09,.43,abs(sin(localP.x*2.6))));
    pixelLight+=pool*tracery*mix(vec3(.96,.16,.037),vec3(.13,.35,1.17),projection)*(1.-.74*night);
    outgoingLight=mix(outgoingLight, outgoingLight*.62+pixelLight*diffuseColor.rgb,interior);
  `;
  // The hand-burnished metal picks up arcs of the windows, dark timber above,
  // and streaks of warm candlelight that move as the observer changes angle.
  const burnish=`
    vec3 vv=normalize(vViewPosition);
    vec3 refRay=inverseTransformDirection(reflect(-vv,normal),viewMatrix);
    vec3 rel=prioryDirection(refRay);
    float edge=pow(1.-max(.0,dot(vv,normal)),3.);
    vec3 wear=texture2D(chiselMap,vNormalMapUv*vec2(.21,.74)).rgb;
    float patina=smoothstep(.44,.69,wear.g*.6+wear.r*.4);
    float dome=exp(-8.*abs(rel.y-.28));
    float panes=pow(abs(cos(rel.z*8.2+rel.x*2.2+localP.z*.13)),9.)*dome;
    float narrow=pow(max(0.,dot(rel,normalize(vec3(.6,.31,.23)))),19.);
    float shine=(exp(-21.*abs(rel.y+.14))+.57*exp(-39.*abs(rel.y-.69)))*(.33+.67*abs(rel.x));
    float striation=.86+.22*wear.g+.054*cos(vNormalMapUv.y*321.);
    vec3 aged=mix(diffuseColor.rgb,vec3(.076,.091,.068),patina*.59)*striation;
    vec3 m=aged*(vec3(.145,.123,.091)+vec3(.28,.38,.62)*(dome*.52+panes*1.6)+vec3(1.,.86,.64)*(shine+narrow)*1.9);
    float glint=pow(max(0.,dot(normalize(altarGlow),-rel)),36.);
    m+=vec3(1.,.74,.38)*flicker*(.074+.62*glint)*warmth;
    m+=vec3(.32,.26,.14)*edge;
    outgoingLight=mix(outgoingLight,m,.29+.62*interior);
  `;
  const base={side:T.DoubleSide,vertexColors:true};
  for(const [k,s,rough,metal] of [['ashlar',1.16,.84,0],['stone',1.12,.81,0],['slate',.85,.64,.11],['timber',1.28,.72,0],['flagstone',.76,.49,.03],['weave',.48,.9,0],['brass',.15,.32,.48]]){
    const solid=k==='brass';
    const material=lib[k]=new BuildingSurface({...base,name:'Priory · '+k,roughness:rough,metalness:metal,map:solid?null:tex(k),normalMap:solid?fine:tex(k,true),normalScale:new T.Vector2(s,s)});
    material.userData.priory=true;
    if(k==='timber')material.detail(grain,3.68,.77);
    else material.detail(fine,k==='stone'?3.28:5.63,.59);
    if(solid){material.emissive.setHex(0x6b350b);material.emissiveIntensity=.08;}
    material.customProgramCacheKey=()=> solid?'priory-gilt-v6':'priory-v6';
    const microrelief=material.onBeforeCompile;
    material.onBeforeCompile=p=>{
      microrelief.call(material,p);
      p.uniforms.prioryClock=time;p.uniforms.chiselMap={value:fine};
      p.uniforms.night=afterDark;
      p.vertexShader='varying vec3 prioryLocal;\n'+p.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nprioryLocal=position;');
      p.fragmentShader='uniform sampler2D chiselMap; uniform float prioryClock,night; varying vec3 prioryLocal;\n'+candleLight+p.fragmentShader
       .replace('#include <opaque_fragment>',injection+(solid?burnish:'')+'\n#include <opaque_fragment>');
    };
  }
  for(const type of ['rose','lancet']){
    lib[type]=new T.MeshBasicMaterial({...base,map:tex(type)});
    lib[type].color.setRGB(2.97,2.83,3.33);
  }
  lib.light=new T.MeshBasicMaterial(base);lib.light.color.setRGB(4.7,3.,1.3);
  lib.shadow=new T.MeshBasicMaterial({...base,transparent:true,depthWrite:false,opacity:.36,color:0x261814});
  return {lib,ready:Promise.all(pending)};
}

export function createChurch(scene){
  const clock={value:0}, {lib,ready}=surfaces(clock);
  const porch=lamps(scene);
  porch.source([-153.65,7.17,35.97],1.86,6.81);
  for(const s of [-1,1])for(let i=-2;i<=2;i++)
    porch.source([-154+6*s,8.1,25+i*4.15],.49,4.32);
  for(const key of ['ashlar','stone','timber','flagstone','slate','weave','brass'])lightField(lib[key]);
  const church=new T.Group();
  church.position.set(-154,5,25);church.rotation.y=prioryYaw;church.name='Priory of the Star';
  scene.add(church);
  const stone=0xcfbfa3, limestone=0xf1dfba, dark=0x786956, grey=0xafaa9e, chalk=0xefe6cf;
  const oak=0x874e2e, walnut=0x502e21, brass=0xebb457, gilt=0xffd681, lead=0x292b32;
  const blue=0x324858,slate=0x465a68, wine=0x982130,red=0xb42837,teal=0x154c53;
  const A='ashlar',C='stone',W='timber',S='slate',G='brass',P='flagstone',R='weave';
  const groups=[],batches=new Map();
  let seed=150993;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const pitch={ashlar:4.15,stone:1.35,slate:3.53,timber:1.81,flagstone:2.85,weave:.47,brass:1.2};
  let x0=0,y0=0,z0=0,s=0,c=1;
  const pos=([x,y,z])=>[x0+c*x+s*z,y0+y,z0-s*x+c*z];
  function at(x,y,z,yaw,fn){
    const old=[x0,y0,z0,c,s];
    [x0,y0,z0]=pos([x,y,z]);
    [c,s]=[cos(yaw)*c-sin(yaw)*s,cos(yaw)*s+sin(yaw)*c];fn();
    [x0,y0,z0,c,s]=old;
  }
  const rgb=new Map();
  function face(k,col,a,b,d,e,uv){
    let batch=batches.get(k);
    if(!batch){batch={p:[],u:[],r:[],i:[]};batches.set(k,batch);}
    const verts=e?[a,b,d,e]:[a,b,d];
    const n=cross(sub(b,a),sub(d,a)),nx=abs(n[0]),ny=abs(n[1]),nz=abs(n[2]);
    if(nx+ny+nz<1e-9)return;
    const scale=1/(pitch[k]||1);
    if(k===W&&!uv&&e)uv=boardUV(a,b,d,e,pitch[k]);
    const j=batch.p.length/3;
    if(!rgb.has(col))rgb.set(col,new T.Color(col));
    const color=rgb.get(col);
    for(let i=0;i<verts.length;i++){
      const v=verts[i],q=pos(v);
      batch.p.push(...q);batch.r.push(color.r,color.g,color.b);
      if(uv)batch.u.push(...uv[i]);
      else if(ny>nx&&ny>nz)batch.u.push(v[0]*scale,v[2]*scale);
      else batch.u.push((nx>nz?v[2]:v[0])*scale,v[1]*scale);
    }
    batch.i.push(j,j+1,j+2);if(e)batch.i.push(j,j+2,j+3);
  }
  function flush(id,range){
    const group=new T.Group();group.name='Priory · '+id;church.add(group);groups.push({group,range});
    for(const [k,b] of batches){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
      g.setAttribute('uv',new T.Float32BufferAttribute(b.u,2));
      g.setAttribute('color',new T.Float32BufferAttribute(b.r,3));
      g.setIndex(b.i);g.computeVertexNormals();g.computeBoundingSphere();
      const m=new T.Mesh(g,lib[k]);m.name=group.name+' · '+k;
      m.receiveShadow=true;m.castShadow=!!pitch[k];
      if(k==='shadow')m.renderOrder=2;
      group.add(m);
    }
    batches.clear();
  }
  function box(k,t,x,y,z,w,h,d){
    const l=x-w/2,r=x+w/2,f=z+d/2,b=z-d/2,top=y+h;
    const a=[l,y,f],v=[r,y,f],u=[r,y,b],j=[l,y,b];
    const A=[l,top,f],B=[r,top,f],D=[r,top,b],E=[l,top,b];
    face(k,t,a,v,B,A);face(k,t,u,j,E,D);face(k,t,v,u,D,B);face(k,t,j,a,A,E);
    face(k,t,A,B,D,E);face(k,t,a,j,u,v);
  }
  function beam(k,col,a,b,w,h=w,roll=0){
    const d=unit(sub(b,a)),v=unit(cross(abs(d[2])<.96?[0,0,1]:[0,1,0],d)),q=cross(d,v);
    const side=mul(plus(mul(v,cos(roll)),mul(q,sin(roll))),w/2),up=mul(plus(mul(q,cos(roll)),mul(v,-sin(roll))),h/2);
    const offsets=[plus(side,up),sub(up,side),mul(plus(side,up),-1),sub(side,up)];
    const l=offsets.map(o=>plus(o,a)),r=offsets.map(o=>plus(o,b));
    for(let i=0;i<4;i++){const j=(i+1)%4;face(k,col,l[i],l[j],r[j],r[i]);}
    face(k,col,...r);face(k,col,...l.reverse());
  }
  function round(k,col,x,y,z,r,rr,h,n=12,caps=true){
    const ring=(i,r,y)=>[x+r*cos(tau*(i+.5)/n),y,z+r*sin(tau*(i+.5)/n)];
    for(let i=0;i<n;i++){
      const a=ring(i,r,y),b=ring(i+1,r,y),d=ring(i+1,rr,y+h),e=ring(i,rr,y+h);
      face(k,col,a,b,d,rr===0?null:e);
      if(caps){face(k,col,[x,y,z],a,b);if(rr>0)face(k,col,[x,y+h,z],d,e);}
    }
  }
  function disk(k,col,x,y,z,r,n=36){
    for(let i=0;i<n;i++){
      const a=tau*i/n,b=tau*(i+1)/n;
      const v=a=>[x+r*cos(a),y+r*sin(a),z];
      const uv=a=>[.5+.5*cos(a),.5+.5*sin(a)];
      face(k,col,[x,y,z],v(a),v(b),null,[[.5,.5],uv(a),uv(b)]);
    }
  }
  function ring(k,col,x,y,z,r,w,d,n=32){
    const v=(i,rad,offset)=>[x+rad*cos(tau*i/n),y+rad*sin(tau*i/n),z+offset];
    for(let i=0;i<n;i++){
      const j=i+1;
      for(const a of axes)face(k,col,v(i,r,a*d),v(j,r,a*d),v(j,r+w,a*d),v(i,r+w,a*d));
      for(const m of [r,r+w])face(k,col,v(i,m,-d),v(j,m,-d),v(j,m,d),v(i,m,d));
    }
  }
  // Two circular arcs intersect at the crown of a Gothic lancet.
  function arch(r,h,i){
    const rad=(r*r+h*h)/(2*r),a=i*Math.asin(h/rad);
    return [r-rad+rad*cos(a),rad*sin(a)];
  }
  function mould(k,col,x,spring,z,r,h,w,d,n=14){
    for(const a of axes){
      const v=(i,r,h,t)=>{const p=arch(r,h,i/n);return [x+a*p[0],spring+p[1],z+t];};
      for(let i=0;i<n;i++){
        const j=i+1;
        for(const t of axes)face(k,col,v(i,r,h,t*d),v(j,r,h,t*d),v(j,r+w,h+w,t*d),v(i,r+w,h+w,t*d));
        for(const m of [0,w])face(k,col,v(i,r+m,h+m,-d),v(j,r+m,h+m,-d),v(j,r+m,h+m,d),v(i,r+m,h+m,d));
      }
    }
  }
  function pillar(x,y,z,h,r){
    round(C,dark,x,y,z,r*1.62,r*1.62,.16,8);
    round(C,stone,x,y+.16,z,r*1.55,r*1.25,.18);
    round(C,limestone,x,y+.34,z,r*1.25,r,.1);
    round(C,stone,x,y+.44,z,r,r,h-.99,14);
    for(const [offset,m,t] of [[-.57,1.15,limestone],[-.47,1.27,stone],[-.365,1.45,limestone],[-.195,1.62,stone],[-.085,1.58,limestone]])
      round(C,t,x,y+h+offset,z,m*r,(m+.10)*r,.1,10);
    round(C,limestone,x,y+h-.29,z,1.45*r,1.69*r,.11);
    round(G,brass,x,y+h-.46,z,r*1.34,r*1.34,.04);
  }
  // A real opening is left between the two wall faces. Recessed windows
  // transmit light and throw a projection onto the nave; the main portal is open.
  function opening(z,span,r,bottom,sp,rise,top,door=false){
    const depth=.7,h=sp+rise-bottom;
    const paneUV=v=>[.5+.5*v[0]/r,(v[1]-bottom)/h];
    const f=[z,z-depth];
    for(const a of axes){
      const x=a*r;
      box(A,stone,a*(span+r)*.5,-.33,z-.35,span-r,top+.33,.7);
      for(const Z of f){
        if(!door)face(A,stone,[0,-.33,Z],[x,-.33,Z],[x,bottom,Z],[0,bottom,Z]);
        face(A,stone,[0,sp+rise,Z],[x,sp+rise,Z],[x,top,Z],[0,top,Z]);
      }
      const v=(i,Z)=>{const p=arch(r,rise,i/16);return [a*p[0],sp+p[1],Z];};
      for(let i=0;i<16;i++){
        const l=v(i,z),u=v(i+1,z),b=v(i,z-depth),t=v(i+1,z-depth);
        for(const [L,U] of [[l,u],[b,t]]){
          if(i===0)face(A,stone,L,U,[x,U[1],L[2]]);
          else face(A,stone,L,U,[x,U[1],L[2]],[x,L[1],L[2]]);
        }
        face(C,dark,l,u,t,b);
        if(!door){
          const p=[[0,sp,z-.31],v(i,z-.31),v(i+1,z-.31)];
          face('lancet',0xffffff,...p,null,p.map(paneUV));
        }
      }
    }
    if(!door){
      const p=[[-r,bottom,z-.31],[r,bottom,z-.31],[r,sp,z-.31],[-r,sp,z-.31]];
      face('lancet',0xffffff,...p,p.map(paneUV));
      box(C,limestone,0,bottom-.155,z-.35,r*2+.65,.15,1.24);
      box(C,dark,0,bottom-.236,z-.35,r*2+.32,.08,1.04);
      for(const offs of [-.35,-.27]){
        const Z=z+offs;
        for(const a of axes)box(G,lead,a*r*.53,bottom,Z,.037,h-rise*.36,.063);
        for(let k=1;k<5;k++)box(G,lead,0,bottom+k*(sp-bottom)/5,Z,.0+r*2,.047,.065);
        box(C,dark,0,bottom,Z,.096,sp-bottom-.21,.108);
        for(const a of axes)mould(C,dark,a*r*.5,sp-.24,Z,r*.5,r*.71,.058,.06,8);
        ring(C,limestone,0,sp+.76*r,Z,r*.228,.057,.073,15);
        ring(G,gilt,0,sp+.76*r,Z,r*.194,.032,.083,15);
      }
    }
    for(const side of axes){
      const Z=z-.35+.375*side;
      mould(C,limestone,0,sp,Z,r,rise,.22,.115);
      mould(C,stone,0,sp,Z+side*.09,r+.17,rise+.17,.143,.12);
      mould(C,dark,0,sp,Z+side*.07,r-.035,rise-.035,.063,.098);
      for(const a of axes){
        box(C,limestone,a*(r+.10),bottom,Z,.19,sp-bottom,.205);
        round(C,stone,a*(r+.195),bottom,Z+.087*side,.105,.105,sp-bottom,8);
        round(C,limestone,a*(r+.195),sp-.16,Z+.087*side,.128,.17,.16,8);
      }
    }
  }
  function rose(z,y,r,w,low,high){
    const p=(i,rad,Z)=>[rad*cos(i*tau/48),y+rad*sin(i*tau/48),Z];
    for(const Z of [z,z-.7]){
      for(const a of axes){
        face(A,stone,[r*a,low,Z],[w*a,low,Z],[w*a,11.055,Z],[r*a,high,Z]);
        face(A,stone,[-r,y+r*a,Z],[r,y+r*a,Z],[r,a===1?high:low,Z],[-r,a===1?high:low,Z]);
      }
      for(let i=0;i<48;i++){
        const a=p(i,r,Z),b=p(i+1,r,Z);
        const v=i=>p(i,r/max(abs(cos(tau*i/48)),abs(sin(tau*i/48))),Z);
        if(i%12===0)face(A,stone,a,b,v(i+1));
        else if(i%12===11)face(A,stone,a,b,v(i));
        else face(A,stone,a,b,v(i+1),v(i));
        if(Z===z)face(C,dark,a,b,p(i+1,r,z-.7),p(i,r,z-.7));
      }
      const g=Z===z?1:-1;
      ring(C,limestone,0,y,Z,r-.025,.25,.12,48);
      ring(C,grey,0,y,Z+.092*g,r+.25,.135,.156,48);
      ring(C,chalk,0,y,Z+.125*g,r+.37,.067,.063,48);
      ring(G,brass,0,y,Z,r-.10,.074,.071,48);
      ring(C,stone,0,y,Z-.21*g,r*.197,.08,.085,36);
      for(let i=0;i<12;i++){
        const a=tau*(i+.5)/12,X=cos(a),Y=sin(a);
        ring(C,limestone,r*.817*X,y+r*.817*Y,Z-.194*g,r*.133,.07,.062,16);
        beam(C,limestone,p(i*4,r*.2,Z-.18*g),p(i*4,r*.98,Z-.18*g),.076,.12);
        beam(G,brass,p(i*4,r*.2,Z-.105*g),p(i*4,r*.98,Z-.105*g),.022,.04);
        const A=p(i*4,r+.15,Z+g*.128),B=p(i*4,r+.49,Z+g*.128);
        beam(C,limestone,A,B,.15,.19);
      }
    }
    disk('rose',0xffffff,0,y,z-.35,r,48);
  }
  function buttress(x,z){
    box(A,grey,x,-.3,z,.82,10.41,.91);
    box(C,stone,x,-.13,z+.54,.89,4.72,.72);
    box(C,limestone,x,.18,z+.22,1.18,.41,1.69);
    box(C,stone,x,.59,z+.19,1.04,.15,1.52);
    box(C,limestone,x,4.39,z+.56,1.06,.21,.93);
    beam(C,stone,[x,4.56,z+.75],[x,5.86,z+.23],.52,.86);
    box(C,stone,x,9.83,z,1.03,.3,1.14);
    box(C,limestone,x,10.13,z,1.19,.19,1.32);
    round(C,chalk,x,10.32,z,.45,.36,.74,8);
    round(S,blue,x,11.06,z,.52,.05,1.22,8);
    round(G,brass,x,12.26,z,.072,.032,.32,8);
  }
  for(const side of axes){
    at(0,0,0,side*pi/2,()=>{
      for(let i=-2;i<=2;i++)at(i*4.16,0,0,0,()=>opening(6.3,2.08,1.24,2.06,6.37,2.02,10.58));
      for(let i=-2.5;i<3;i++)buttress(i*4.16,6.48);
      for(const [y,d,h] of [[.05,.24,.54],[1.15,.22,.25],[9.35,.24,.28],[10.14,.38,.34]])box(C,limestone,0,y,6.32,21.4,h,d);
      for(let i=-16;i<=16;i++)box(C,stone,i*.627,9.72,6.37,.29,.4,.44);
    });
    at(0,0,0,side>0?0:pi,()=>{
      if(side>0){
        opening(10.59,2.66,1.85,.42,4.19,2.59,7.58,true);
        for(const a of axes)at(a*4.48,0,0,0,()=>opening(10.59,1.82,.685,1.91,5.76,1.28,7.58));
        rose(10.59,10.01,1.93,6.3,7.58,12.57);
      }else{
        for(const a of [-1,0,1]){
          at(a*2.72,0,0,0,()=>opening(10.59,1.36,.89,1.83,4.33,1.34,6.37));
        }
        for(const a of axes)box(A,stone,5.19*a,-.31,10.24,2.22,6.68,.7);
        rose(10.59,9.58,2.72,6.3,6.37,12.57);
      }
      for(const Z of [9.89,10.59]){
        face(A,stone,[-(side>0?1.93:2.72),12.57,Z],[(side>0?1.93:2.72),12.57,Z],[0,18.315,Z]);
        for(const a of axes)face(A,stone,[a*(side>0?1.93:2.72),12.57,Z],[a*6.3,11.055,Z],[0,18.315,Z]);
      }
      for(const a of axes){
        beam(C,stone,[0,18.04,10.69],[a*6.46,10.18,10.69],.28,.34);
        for(let i=0;i<10;i++)box(C,limestone,a*(.38+i*.56),17.49-i*.68,10.77,.29,.49,.22);
        box(C,stone,a*5.93,.07,10.68,.58,10.46,.45);
      }
      for(let i=0;i<3;i++)box(C,limestone,0,13.05+.118*i,10.65,(2-i)*.19+4.77,.09,.23);
      for(const x of [-1,0,1])mould(C,limestone,x*1.31,14.69-abs(x)*.37,10.69,.43,.82,.115,.12);
    });
    const a=[0,18.4,-11.13],b=[side*6.91,10.39,-11.13],u=[side*6.91,10.39,11.13],v=[0,18.4,11.13];
    face(S,slate,a,b,u,v,[[0,3.03],[0,0],[6.42,0],[6.42,3.03]]);
    for(const z of [-11.02,11.02])beam(C,limestone,[0,18.46,z],[side*6.91,10.42,z],.37,.34);
    box(W,walnut,6.76*side,10.26,0,.28,.28,22.22);
    box(S,blue,6.87*side,10.37,0,.21,.18,22.37);
  }
  // Small masonry returns close the gable corners at the pitched roof.
  for(const side of axes){
    for(let j=0;j<15;j++){
      const f=(j+.5)/15;
      box(S,blue,side*(.16+6.72*f),18.36-7.87*f,0,.095,.108,22.2);
    }
  }
  box(S,blue,0,18.23,0,.41,.32,22.58);
  for(let j=0;j<4;j++)box(C,j%2?limestone:stone,0,-.045,11.09+.39*(3-j),5.97-.17*j,.16+j*.111,1.29);
  box(P,stone,0,.09,0,12.14,.36,21.94);
  // The recessed portal has open, iron-bound doors resting against the jambs.
  for(let i=0;i<3;i++){
    const r=1.93+.254*i;
    mould(C,i%2?stone:chalk,0,4.19,10.87+i*.095,r,2.67+i*.254,.215,.14);
    for(const a of axes)pillar(a*(r+.09),.35,10.87+i*.095,3.87,.123);
  }
  for(const a of axes)at(a*1.748,.45,10.6,a*.74,()=>{
    box(W,walnut,0,0,.902,.135,3.65,1.804);
    for(let i=0;i<8;i++){
      const z=.13+.216*i;
      box(W,i%2?oak:0x734128,-a*.073,.07,z,.034,3.52,.203);
      for(const y of [.47,1.76,3.12])box(G,brass,-a*.133,y,z,.038,.055,.059);
    }
    for(const y of [.47,1.76,3.12])box(G,lead,-a*.102,y-.035,.904,.046,.126,1.782);
    at(-a*.15,1.54,1.39,-a*pi/2,()=>{
      ring(G,brass,0,0,0,.112,.036,.018,14);
      box(G,brass,0,.107,0,.096,.114,.139);
    });
  });
  // Open belfry, standing-seam steeple and gilt wind vane.
  at(0,0,-5.36,pi/8,()=>{
    round(A,grey,0,13,0,4.08,4.08,6.37,8);
    for(const [y,r,h,t] of [[18.63,4.22,.11,stone],[18.78,4.31,.21,limestone],[18.99,4.56,.32,stone],[19.31,4.39,.22,chalk],[24.72,4.25,.38,stone],[25.1,4.56,.27,limestone],[25.37,4.48,.21,blue]])
      round(C,t,0,y,0,r,r,h,8);
    for(let i=0;i<8;i++)at(0,0,0,i*pi/4,()=>{
      pillar(1.48,19.5,3.58,3.38,.333);
      mould(C,stone,0,22.76,3.58,1.24,1.89,.28,.4);
      box(A,grey,1.44,22.75,3.58,.432,2.07,.68);
      for(const sign of axes)beam(C,limestone,[0,24.7,3.75],[1.24*sign,22.92,3.75],.15,.22);
      round(S,blue,1.63,25.43,3.91,.48,.03,2.43,8);
      round(G,gilt,1.63,27.82,3.91,.073,.014,.44);
    });
    round(G,0xb48142,0,20.31,0,1.23,.85,.81,20);
    round(G,0xb48142,0,21.12,0,.85,.58,1.47,20);
    round(W,oak,0,22.59,0,.12,.12,2.21,8);
    round(S,blue,0,25.57,0,4.87,3.82,1.95,8);
    round(S,0x315061,0,27.52,0,3.82,.16,11.8,8);
    for(let i=0;i<8;i++){
      const a=pi*(i+.5)/4;
      beam(S,0x6c8d8c,[3.84*cos(a),27.48,3.84*sin(a)],[.16*cos(a),39.32,.16*sin(a)],.11);
    }
    round(G,gilt,0,39.26,0,.152,.039,2.18);
    round(G,gilt,0,39.42,0,.24,.25,.38);
    box(G,brass,.19,40.76,0,1.98,.091,.075);
    face(G,brass,[.38,40.85,0],[1.32,41.,0],[.83,41.5,0],[.27,41.36,0]);
  });
  flush('Masonry, belfry and stained glass',Infinity);
  // Five nave bays with ribs gathered into attached columns, and an oak roof lining.
  const flames=[];
  function candle(x,y,z,h,r){
    round(G,brass,x,y,z,r*1.68,r*1.6,.043,8);
    round(C,0xffe8b5,x,y+.03,z,r,r,h,8);
    const tip=y+h+.03;
    round('light',0xffb334,x,tip,z,r*.83,.004,.16,7);
    flames.push(...pos([x,tip+.069,z]));
  }
  for(const side of axes){
    const q=i=>arch(5.74,6.72,i/22);
    for(let i=0;i<22;i++){
      const a=q(i),b=q(i+1);
      const v=(p,z)=>[side*p[0],6.21+p[1],z];
      face(W,i%3?oak:0x723a22,v(a,-9.98),v(b,-9.98),v(b,9.98),v(a,9.98),[[i*.29,0],[(i+1)*.29,0],[(i+1)*.29,11.55],[i*.29,11.55]]);
      if(i%3===0)beam(W,walnut,v(a,-9.97),v(a,9.97),.145);
    }
    box(C,limestone,side*5.55,.48,0,.25,.18,20.2);
    for(const z of [-6.21,-2.08,2.08,6.21]){
      pillar(side*5.14,.46,z,6.3,.29);
      for(const s of axes)pillar(side*4.94,.45,z+s*.26,6.32,.132);
      box(C,limestone,side*5.21,6.73,z,.94,.23,1.12);
      box(C,stone,side*5.2,.58,z,1.15,.35,1.35);
      box(G,brass,side*4.91,3.27,z,.29,.52,.18);
      beam(G,0x996c37,[4.88*side,3.55,z],[4.36*side,3.26,z],.083);
      beam(G,brass,[4.85*side,3.37,z],[4.56*side,3.07,z],.057);
      beam(G,brass,[4.56*side,3.07,z],[4.39*side,3.22,z],.057);
      round(G,gilt,4.4*side,3.06,z,.018,.074,.12);
      round(G,0x926530,4.4*side,3.18,z,.074,.115,.075);
      round(G,brass,4.4*side,3.24,z,.112,.213,.127,18);
      round(G,gilt,4.4*side,3.352,z,.219,.218,.036,18);
      candle(4.4*side,3.38,z,.37,.075);
      if(side>0){
        mould(C,limestone,0,6.83,z,4.74,5.71,.32,.206,18);
        mould(G,brass,0,6.83,z,4.73,5.7,.073,.22,18);
        round(G,brass,0,12.31,z,.15,.41,.32);
      }
    }
    at(side*5.155,0,0,-side*pi*.5,()=>{
      for(let i=-2;i<=2;i++){
        mould(C,stone,i*4.16,6.81,0,1.83,2.66,.21,.16);
        mould(C,limestone,i*4.16,6.81,.12,1.77,2.61,.086,.082);
        for(let j=0;j<4;j++)box(W,oak,i*4.16+j*.72-1.08,.61,-.37,.693,1.05,.094);
        box(W,walnut,i*4.16,1.59,-.34,3.08,.116,.14);
      }
    });
  }
  box(W,walnut,0,12.62,0,.28,.24,20.24);
  for(const z of [-3.75,2.35])at(0,z<0?5.12:1.93,0,0,()=>{
    round(G,brass,0,5.02,z,.036,.036,7.73-(z<0?5.12:1.93),7);
    for(let j=0;j<12;j++){
      const a=j*tau/12,b=(j+1)*tau/12;
      const v=(a,y,r)=>[r*cos(a),y,z+r*sin(a)];
      beam(G,0x856534,v(a,5.04,.97),v(b,5.04,.97),.088,.15);
      beam(G,gilt,v(a,4.956,1.007),v(b,4.956,1.007),.026);
      beam(G,gilt,v(a,5.118,1.007),v(b,5.118,1.007),.021);
      beam(G,0xa07948,v(a,4.91,.969),v(b,4.91,.969),.035);
      const m=(a+b)*.5;
      beam(G,brass,v(a,4.94,.983),v(m,4.734,.966),.031);
      beam(G,brass,v(b,4.94,.983),v(m,4.734,.966),.031);
      round(G,gilt,.966*cos(m),4.665,z+.966*sin(m),.013,.073,.092,7);
      round(G,brass,.966*cos(m),4.757,z+.966*sin(m),.073,.015,.063,7);
      round(G,brass,.97*cos(a),5.074,z+.97*sin(a),.065,.124,.067,10);
      if(j%3===0)beam(G,brass,v(a,5.08,.97),[0,6.41,z],.036);
      candle(.97*cos(a),5.07,z+.97*sin(a),.216,.044);
    }
    round(G,gilt,0,4.63,z,.012,.088,.154,12);
    round(G,0xa07337,0,4.784,z,.088,.203,.226,16);
    round(G,gilt,0,5.006,z,.22,.23,.067,16);
    round(G,brass,0,5.067,z,.211,.045,.21,16);
  });
  // Ogee pew ends, slatted backs and kneelers.
  for(let k=0;k<7;k++)for(const a of axes){
    const z=6.25-k*1.56,x=2.883*a;
    box(W,oak,x,.878,z,2.81,.102,.54);
    box(W,walnut,x,.628,z,2.67,.222,.24);
    box(W,walnut,x,1.33,z+.28,2.82,.099,.146);
    box(W,oak,x,1.408,z+.28,2.89,.063,.17);
    box(W,0x9d6844,x,.57,z+.55,2.44,.114,.16);
    for(let i=0;i<11;i++)box(W,i%3?oak:0x744329,x+(i-5)*.238,.95,z+.28,.204,.412,.081);
    for(const b of axes){
      const xx=x+b*1.343;
      box(W,walnut,xx,.47,z+.021,.169,.67,.652);
      box(W,oak,xx,.56,z+.044,.187,.483,.503);
      box(W,oak,xx,1.152,z+.27,.161,.399,.143);
      box(W,0xb47441,xx,.46,z,.23,.121,.754);
      beam(W,oak,[xx,1.147,z-.232],[xx,1.388,z+.267],.149,.19);
      round(W,oak,xx,1.55,z+.269,.112,.051,.129,8);
      round(G,brass,xx,1.68,z+.269,.05,.008,.091,8);
    }
  }
  // Processional runner, barber-pole inlays and brass sunbursts.
  function runner(y,z,d){
    box(R,wine,0,y,z,2.39,.027,d);
    for(const a of axes){
      box(R,red,a*.97,y+.026,z,.31,.006,d);
      for(const x of [.887,1.069,1.135])box(R,gilt,x*a,y+.034,z,.033,.009,d);
    }
    for(let i=0;i<Math.floor(d/.34);i++){
      const zz=z+.16+i*.34-d/2;
      for(const a of axes){
        const u=.976*a;
        face(R,brass,[u,y+.04,zz+.157],[u+.069,y+.04,zz],[u,y+.04,zz-.157],[u-.069,y+.04,zz]);
      }
    }
    for(let k=1;k<d/2;k++){
      const v=(i,r)=>[cos(i*pi/8)*r,y+.039,z-d*.5+k*2+r*sin(i*pi/8)];
      for(let i=0;i<16;i++)face(R,0xc59351,v(i,0),v(i,i%2?.098:.344),v(i+1,i%2?.344:.098));
    }
  }
  runner(.451,2.767,14.87);
  for(let i=0;i<3;i++){
    const z=-4.77-.36*i,y=.45+.17*i;
    box(P,stone,0,y,(z-10.1)*.5,11.35,.17,10.1+z);
    box(C,limestone,0,y+.095,z,11.3,.074,.14);
    box(R,wine,0,y,z+.082,2.39,.174,.036);
    runner(y+.17,z-.086,.34);
  }
  runner(.963,-6.54,1.69);
  // Dais, altar, embroidered frontal, votive candles and a gilded reredos.
  box(C,limestone,0,.97,-7.41,4.67,.153,1.51);
  box(A,stone,0,1.123,-7.42,4.35,.86,1.28);
  box(C,limestone,0,1.983,-7.426,4.626,.178,1.54);
  box(R,0xfff7d7,0,2.161,-7.43,4.669,.066,1.568);
  box(R,teal,0,1.32,-6.634,1.42,.92,.046);
  box(R,gilt,0,1.367,-6.604,1.42,.081,.019);
  for(const a of axes){
    box(R,gilt,a*.667,1.327,-6.606,.063,.914,.017);
    for(let i=0;i<4;i++){
      const x=a*(1.17+.265*i),h=.25+.13*i;
      candle(x,2.21,-7.49,h,.062);
    }
    for(let i=0;i<3;i++){
      const x=a*(2.86+.47*i);
      const h=1.88-.25*i;
      round(G,brass,x,.96,-7.38,.31,.29,.061,14);
      round(G,0x967244,x,1.021,-7.38,.264,.123,.219,14);
      round(G,brass,x,1.24,-7.38,.085,.059,h,16);
      for(const k of [.06,.22,h-.34,h-.23]){
        round(G,gilt,x,1.24+k,-7.38,.106,.14,.053,14);
        round(G,0xb67a39,x,1.293+k,-7.38,.14,.097,.069,14);
      }
      round(G,brass,x,1.24+h,-7.38,.07,.236,.22,16);
      round(G,gilt,x,1.442+h,-7.38,.233,.251,.045,16);
      candle(x,1.46+h,-7.38,.453,.074);
    }
    for(const z of [-8.56,-6.06]){
      pillar(a*4.21,.99,z,4.64,.195);
      round(C,limestone,4.21*a,5.61,z,.35,0,1.33,8);
      round(G,gilt,4.21*a,6.93,z,.099,.018,.48,8);
    }
    const x=a*4.0;
    box(R,teal,x,3.21,-9.36,1.04,4.11,.084);
    for(const b of axes){
      box(R,brass,x+b*.49,3.22,-9.3,.064,4.1,.035);
      face(R,teal,[x,3.21,-9.32],[x+b*.52,3.21,-9.32],[x,2.57,-9.32]);
      beam(G,brass,[x,2.57,-9.28],[x+b*.52,3.21,-9.28],.048);
    }
    box(G,gilt,x,7.32,-9.35,1.47,.11,.18);
    ring(G,brass,x,5.73,-9.28,.292,.043,.029,22);
    box(G,brass,x,4.23,-9.27,.073,2.421,.077);
  }
  function star(y,z,r){
    const v=(i,rad)=>[r*rad*cos(i*pi/8),y+r*rad*sin(i*pi/8),z];
    for(let i=0;i<16;i++)face(G,i%2?gilt:brass,[0,y,z+.164*r],v(i,i%2?.321:1.),v(i+1,i%2?1.:.321));
    ring(G,brass,0,y,z-.043,r*.58,r*.081,r*.07,30);
    ring(G,gilt,0,y,z-.024,r*.665,r*.026,r*.042,30);
    disk(G,0xe3b870,0,y,z+r*.176,r*.127,15);
  }
  star(1.842,-6.58,.301);
  star(3.95,-8.34,1.29);
  round(G,brass,0,.98,-8.35,.073,.078,2.74);
  box(W,walnut,0,2.263,-7.18,.82,.066,.467);
  box(C,0xffe5ae,0,2.326,-7.18,.79,.105,.414);
  flush('Nave and shrine',135);

  // Candle bloom is batched separately so dozens of flames need no point lights.
  const n=64,data=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const d=hypot(i+.5-n/2,j+.5-n/2)*2/n;
    data.set([255,255,255,Math.round(255*max(0,1-d)**3)],(i+j*n)*4);
  }
  const halo=new T.DataTexture(data,n,n);
  halo.minFilter=halo.magFilter=T.LinearFilter;halo.needsUpdate=true;
  const glow=new T.Points(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(flames,3)),
    new T.PointsMaterial({color:0xff9d39,opacity:.66,size:1.4,map:halo,transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
  glow.name='Candlelight';groups[1].group.add(glow);
  return {ready,update(t,camera,night=0){
    clock.value=t;
    for(const type of ['lancet','rose'])lib[type].color.setRGB(2.97,2.83,3.33).multiplyScalar(1-.29*night);
    const p=camera.position;
    const d2=(p.x+154)**2+(p.y-13)**2+(p.z-25)**2;
    groups[1].group.visible=d2<135*135;
    glow.material.opacity=.68+.076*sin(t*6.42)+.052*sin(t*3.5);
  }};
}
