import * as T from 'three';
import {windGLSL,foliageUniforms} from './foliage.js';
import {traceGLSL,traceUniforms} from './swardTracks.js';
import {stream,flowers} from './pasturePlants.js';

const {cos,sin,PI,hypot,min,max,floor}=Math,tau=PI*2;
// Transport endpoints in the same space as the stalks in prairie.js.
// Each anchor packs the root, heading, stem height and attachment offset.
const stalk=`
attribute vec4 fromStem,toStem;
attribute vec4 headings;
vec3 branch(vec4 root,vec2 yaw,float t,float offset){
  vec2 arm=mat2(yaw.x,yaw.y,-yaw.y,yaw.x)*vec2(.105,.051);
  vec2 wind=elderWind(root.xyz);
  float fast=sin(root.x*9.17-root.z*12.3-elderClock*6.6+.105*13.*t);
  vec2 breeze=.29*wind+vec2(-.046,.057)*fast*(.26+.65*wind.x);
  float b=.92*t,weight=b*b*root.w;
  vec4 hit=readTracks(root.xz);
  float crop=max(.86*hit.z,hit.w*.97)*clamp(b*1.6,0.,1.);
  vec2 press=hit.xy*.69*b+vec2(.17,.12)*hit.w*b;
  vec2 dx=arm*t+press+breeze*weight;
  float dy=(b+offset-.56*dot(breeze,breeze)*weight)*(1.-crop);
  return root.xyz+root.w*vec3(dx.x,dy,dx.y);
}
`;

function geometry(){
  const xyz=[],colors=[],fold=[],faces=[],color=new T.Color();
  function v(x,y,z,c,side=0){
    color.setHex(c);
    xyz.push(x*.001,y*.001,z*.001);colors.push(color.r,color.g,color.b);fold.push(side);
    return fold.length-1;
  }
  function ellipsoid(x,y,z,a,b,h,c,side=0){
    const n=9;
    for(let j=0;j<=7;j++)for(let i=0;i<n;i++){
      const u=i*tau/n,t=j*PI/7;
      const k=v(x+a*cos(u)*sin(t),y+b*sin(u)*sin(t),z+h*cos(t),c,side);
      if(!j)continue;
      const q=i+1<n?k+1:k+1-n;
      faces.push(k-n,k,q,q,k-n,q-n);
    }
  }
  function filament(p,q,w,c,side=0){
    faces.push(v(...p,c,side),v(p[0]+w,p[1],p[2]-w,c,side),v(...q,c,side));
  }
  function finish(){
    const g=new T.InstancedBufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('fold',new T.Float32BufferAttribute(fold,1));
    g.setIndex(faces);g.computeVertexNormals();
    return g;
  }
  return {v,faces,ellipsoid,filament,finish};
}
function insect(bee){
  const {v,faces,ellipsoid,filament,finish}=geometry();
  const ink=0x26191a,jet=0x17161a;
  ellipsoid(0,0,0,bee?4.6:1.92,bee?4.2:1.9,bee?6.8:11,ink);
  ellipsoid(0,0,bee?6.1:9,bee?3.5:2.18,bee?3.2:2.1,2,jet);
  if(bee){
    ellipsoid(0,0,-6,4.2,4.2,5.9,jet);
    ellipsoid(0,0,-9.1,3.55,3.55,3.37,0xf4e2bc);
    for(const z of [-4.9,2.9])ellipsoid(0,0,z,4.76,4.72,1.88,0xe6a426);
  }
  for(const side of [-1,1]){
    const x=n=>n*side;
    filament([x(1),0,7],[x(bee?5:9),4,bee?11:21],.68,ink);
    for(let j=0;j<3;j++)filament([0,-1,4-j*3],[x(6),-5,5-j*4],.69,ink);
    if(bee){
      const points=[[2,2],[6,4],[16,5],[19,1],[17,-1],[5,-3]];
      for(let j=1;j<points.length-1;j++){
        for(const k of [0,j,j+1])faces.push(v(x(points[k][0]),1,points[k][1],k%2?0xb3b3a5:0xece1cb,side));
      }
      ellipsoid(x(4),-3,-3,1.4,1.3,1.6,0xf1a900);
      continue;
    }
    // Fritillary. A black net of veins divides the amber scales. Ivory
    // spots punctuate both the rounded hindwing and the hooked forewing.
    for(const border of [
      [[4,1],[11,-2],[21,-5],[24,-11],[23,-14],[19,-18],[14,-19],[8,-18],[4,-12],[2,-6]],
      [[2,5],[13,16],[24,20],[32,19],[36,16],[36,11],[33,7],[30,2],[25,-2],[19,-5],[4,-3]]
    ]){
      const c=border.length===10?0xb85b23:0xe77c24;
      for(let i=1;i<border.length;i++){
        let prev;
        for(const f of [0,.46,.70,.78,.92,1]){
          const a=border[i-1],b=border[i];
          const [u,z]=[2+(a[0]-2)*f,a[1]*f],w=border.length===10?.72:1;
          const s=f<.1?ink:f===.78&&i%3!==1?0xf0af45:f>.77?jet:c;
          const j=v(x(u),w,z,s,side);
          v(x(2+(b[0]-2)*f),w,b[1]*f,s,side);
          if(prev!==undefined)faces.push(prev,prev+1,j,j,j+1,prev+1);
          prev=j;
        }
        const [u,z]=border[i];
        filament([x(u),1.34,z],[x(2),1.18,0],.57,ink,side);
        if(i%3!==1)ellipsoid(x(2+(u-2)*.882),1.22,z*.882,.82,.26,1.03,0xffedb4,side);
        if(i%2===0)ellipsoid(x(2+(u-2)*.582),1.21,z*.582,1.14,.26,1.24,ink,side);
      }
    }
  }
  return finish();
}
function silk(){
  const pts=[],color=[];
  function v(u,y,opacity){
    pts.push(u,y,0);color.push(opacity);
  }
  const rand=stream(7236);
  const rays=21,rings=15;
  const a=Array.from({length:rays},(_,i)=>(i+rand()*.38)*tau/rays);
  function node(i,j,t){
    const u=.48+.365*t*cos(a[i%rays]),y=.57+.398*t*sin(a[i%rays]);
    return [u,y-.053*t*sin(PI*u)+.017*sin(3*a[i%rays])*t,.61+rand()*.36];
  }
  for(let i=0;i<rays;i++){
    const p=node(i,0,1);
    v(.48,.57,.8);v(...p);
    if(i%3===0){v(...p);v(p[0]<.5?0:1,p[1],.95);}
    for(let j=1;j<=rings;j++){
      const t=.09+.91*(j+a[i]/tau)/(rings+1);
      const q=node(i,j,t),r=node(i+1,j,t+.002);
      if(rand()<.048)continue;
      const mid=[(q[0]+r[0])*.5,(q[1]+r[1])*.5-.014*t,.58];
      v(...q);v(...mid);v(...mid);v(...r);
    }
  }
  const g=new T.InstancedBufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setAttribute('glimmer',new T.Float32BufferAttribute(color,1));
  return g;
}

function batch(group,kind){
  const web=kind===2,bee=kind===1;
  const g=web?silk():insect(bee),capacity=42;
  const params=new T.InstancedInterleavedBuffer(new Float32Array(capacity*16),16);
  params.setUsage(T.DynamicDrawUsage);
  for(const [k,name] of ['fromStem','toStem','headings','schedule'].entries())
    g.setAttribute(name,new T.InterleavedBufferAttribute(params,4,k*4));
  const common=windGLSL+traceGLSL+stalk+'attribute vec4 schedule; uniform float summer;\n';
  const summer={value:1};
  const uniforms={...foliageUniforms,...traceUniforms,summer};
  if(web){
    const mat=new T.ShaderMaterial({
      uniforms,transparent:true,blending:T.AdditiveBlending,depthWrite:false,
      vertexShader:common+`
        uniform float elderDew,elderDay;
        uniform vec3 elderSun;
        attribute float glimmer;
        varying float opacity;
        void main(){
          vec3 p=mix(branch(fromStem,headings.xy,position.y,0.),branch(toStem,headings.zw,position.y,0.),position.x);
          vec3 v=cameraPosition-p;
          float d=length(v);
          float glint=pow(max(0.,dot(normalize(v),-elderSun)),3.);
          float dew=smoothstep(.72,.95,glimmer)*elderDew;
          opacity=(.037+.105*glint+.55*dew)*glimmer*elderDay*(1.-smoothstep(1.8,6.,d));
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }
      `,
      fragmentShader:`
        varying float opacity;
        void main(){gl_FragColor=vec4(.87,.95,1.,opacity);}
      `
    });
    const obj=new T.LineSegments(g,mat);
    obj.name='Meadow orb webs';obj.frustumCulled=false;
    group.add(obj);
    return {obj,params,summer};
  }
  const m=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  m.customProgramCacheKey=()=>bee?'bumblebee':'fritillary';
  m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms);
    s.vertexShader=common+'attribute float fold;\n'+s.vertexShader.replace('#include <beginnormal_vertex>',`
      float t=fract(elderClock*schedule.x+schedule.y);
      float u=t<.5?smoothstep(.15,.5,t):1.-smoothstep(.65,1.,t);
      float fly=sin(u*3.14159265);
      vec3 p0=branch(fromStem,headings.xy,1.,schedule.z);
      vec3 p1=branch(toStem,headings.zw,1.,schedule.w);
      vec3 center=mix(p0,p1,u);
      float ax=elderClock+schedule.y*16.;
      vec3 sway=vec3(.19*cos(3.4*ax),.39+.135*sin(5.*ax),.27*sin(3.*ax));
      center+=sway*fly;
      float theta=atan(p1.x-p0.x,p1.z-p0.z)+3.14159265*step(.5,t)+.66*sin(ax*4.)*fly;
      mat2 yaw=mat2(cos(theta),-sin(theta),sin(theta),cos(theta));
      float angle=`+(bee?'sin(194.*ax)*.69':'1.18+.21*sin(6.*ax)+fly*(-.68+sin(49.*ax)*.99)')+`;
      mat2 flap=mat2(cos(fold*angle),sin(fold*angle),-sin(fold*angle),cos(fold*angle));
      vec3 objectNormal=normal;
      objectNormal.xy=flap*objectNormal.xy;
      objectNormal.xz=yaw*objectNormal.xz;
    `).replace('#include <begin_vertex>',`
      vec3 shape=position;
      shape.xy=flap*shape.xy;
      shape.xz=yaw*shape.xz;
      float range=distance(cameraPosition,center);
      vec3 transformed=center+shape*summer*(1.-smoothstep(8.,14.,range))*smoothstep(.19,.47,range);
    `);
  };
  const obj=new T.Mesh(g,m);
  obj.name=bee?'Buff-tailed bumblebees':'Fritillary butterflies';
  obj.frustumCulled=false;obj.receiveShadow=true;
  group.add(obj);
  return {obj,params,summer};
}

// Each 8 m patch retains the same flowers and visits after stream-out. A
// butterfly feeds, takes a curved return flight and settles on its next stem.
function visits(cell){
  const r=stream(Math.imul(cell.i,7767551)^Math.imul(cell.j,3234981));
  const plants=[],stops=[[],[],[]];
  for(const [i,block] of cell.data[7].entries())if(block){
    for(let j=0;j<block.length;j+=12){
      const top=flowers[i][2]===1?.104:flowers[i][2]===2?.05:.02;
      plants.push({p:block.subarray(j,j+6),top:top+.009});
    }
  }
  if(plants.length<2)return stops;
  function link(which,a,b){
    stops[which].push(a.p[0],a.p[1],a.p[2],a.p[3],b.p[0],b.p[1],b.p[2],b.p[3],
      a.p[4],a.p[5],b.p[4],b.p[5],.082+.097*r(),r(),a.top,b.top);
  }
  const home=cell.i===-25&&cell.j===101;
  for(let k=0;k<(home?4:3);k++){
    if(!home&&r()>(k?.69:.48))continue;
    const a=plants[floor(r()*plants.length)];
    for(let j=0;j<18;j++){
      const b=plants[floor(r()*plants.length)];
      const d=hypot(a.p[0]-b.p[0],a.p[2]-b.p[2]);
      if(d>.38&&d<3.22){link(k?1:0,a,b);break;}
    }
  }
  if(home||r()<.47)for(const a of plants){
    if(a.p[3]<.65)continue;
    const b=plants.find(q=>{const d=hypot(a.p[0]-q.p[0],a.p[2]-q.p[2]);
      return q.p[3]>.64&&d>.28&&d<.59;});
    if(b){link(2,a,b);break;}
  }
  return stops;
}

export function pollinators(group){
  const batches=[0,1,2].map(k=>batch(group,k));
  const routes=[];
  let previous=null,lastQuality,day=false;
  return (visible,hour,quality)=>{
    const sunlight=T.MathUtils.smoothstep(hour,6.1,7.3)*(1-T.MathUtils.smoothstep(hour,16.8,17.95));
    for(const {summer} of batches)summer.value=sunlight;
    if(previous===visible&&day===!!sunlight&&lastQuality===quality)return;
    // A small turn often repeats the same ordered feeding patches. Route
    // identity also detects rebuilt flowers in a retained cell.
    let dirty=day!==!!sunlight||lastQuality!==quality,count=0;
    if(sunlight)for(const cell of visible){
      if(cell.dist>22)break;
      if(!cell.data[7])continue;
      const route=cell.visitors??=visits(cell);
      if(routes[count]!==route)dirty=true;
      routes[count++]=route;
    }
    previous=visible;lastQuality=quality;day=!!sunlight;
    if(!dirty&&routes.length===count)return;
    routes.length=count;
    for(const [k,{obj,params}] of batches.entries()){
      let i=0;
      for(const stops of routes){
        const route=stops[k];
        if(i+route.length>params.array.length)break;
        params.array.set(route,i);i+=route.length;
      }
      obj.visible=i>0;obj.geometry.instanceCount=i/16;
      if(i){params.clearUpdateRanges();params.addUpdateRange(0,i);params.needsUpdate=true;}
    }
  };
}
