import * as T from 'three';
import {texture} from './terrain.js';
import {setDepthMode} from './precision.js';
import {nightSky,dustTexture} from './night.js';
const V=T.Vector3;
export async function createSky(scene,light) {
  const [clouds,moon]=await Promise.all([texture('clouds.jpg',false),texture('moon.jpg',false)]);
  clouds.wrapS=T.RepeatWrapping;
  const uniforms={sun:{value:light.solar},moon:{value:light.moon},clouds:{value:clouds},clock:{value:0},warmth:{value:0},
    moonMap:{value:moon},skyNoise:{value:dustTexture()},night:{value:0}};
  const mat=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms,
    vertexShader:`varying vec3 ray;
    void main(){
      ray=position;
      vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      #ifdef USE_REVERSED_DEPTH_BUFFER
        gl_Position=vec4(clip.xy,0.,clip.w);
      #else
        gl_Position=clip.xyww;
      #endif
    }`,
    fragmentShader:`varying vec3 ray;
    uniform sampler2D clouds;
    uniform float clock,warmth;
    uniform vec3 sun;
    ${nightSky}
    vec3 daylight(vec3 d){
      float e=asin(clamp(d.y,0.,1.));
      // Anchor the panoramic clouds to the world. Moving the light through
      // the sky must not rotate or stretch the cloud layer around the viewer.
      vec2 f=vec2(-.915,.404);
      float ang=atan(dot(d.xz,vec2(-f.y,f.x)),dot(d.xz,f));
      float v=e+.203*sin(min(1.,e/.635)*1.570796)*(1.-smoothstep(.87,1.58,e));
      float u=.595+ang*.15915494+sin(clock*.013)*.012;
      vec3 cloud=textureLod(clouds,vec2(u,1.-v*.63661977),.25).rgb;
      cloud=pow(cloud,vec3(3.03))*8.;
      float glow=clamp(dot(d,sun),0.,1.);
      cloud*=1./(1.+max(0.,cloud.g-1.25)*.52*(1.-pow(glow,12.)));
      float horizon=exp(-max(0.,d.y)*5.6);
      vec3 blue=mix(vec3(.12,.34,.65),vec3(.67,.86,1.06),horizon);
      vec3 sky=mix(blue,cloud*vec3(.65,.8,1.04),.68);
      sky+=vec3(1.,.8,.53)*pow(glow,7.)*.53;
      sky=mix(sky,vec3(.87,1.04,1.14),1.-smoothstep(-.04,.136,d.y));
      sky=mix(sky,sky*vec3(1.,.67,.54)+vec3(.51,.22,.105)*horizon,warmth);
      // The last light reddens the cloud base in a band facing the sun.
      float low=1.-smoothstep(-.05,.28,sun.y);
      float embers=exp(-abs(d.y-.069)*5.)*(.19+.81*pow(glow,3.));
      float lit=clamp(cloud.g*.8,.16,1.);
      vec3 twilight=sky*mix(vec3(.105,.15,.32),vec3(.5,.24,.27),horizon);
      twilight+=vec3(1.45,.328,.077)*embers*(.44+lit);
      twilight+=vec3(.36,.093,.109)*lit*exp(-abs(d.y-.26)*4.);
      sky=mix(sky,twilight,low);
      vec3 discColor=mix(vec3(1.,.74,.38),vec3(1.,.32,.083),low);
      float disc=smoothstep(.999922,.99997,glow)*smoothstep(-.014,.014,sun.y);
      sky+=discColor*(pow(glow,137.)*1.35+pow(glow,1800.)*3.+disc*22.);
      return sky;
    }
    void main(){
      vec3 d=normalize(ray);
      vec3 sky=vec3(0.);
      if(night<1.)sky=daylight(d)*(1.-night);
      if(night>0.)sky+=starlight(d)*night;
      gl_FragColor=vec4(sky,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const dome=new T.Mesh(new T.SphereGeometry(1,32,16),mat);
  dome.frustumCulled=false;dome.renderOrder=1000;scene.add(dome);
  return {update(t,warmth,night){uniforms.clock.value=t;uniforms.warmth.value=warmth;uniforms.night.value=night;}};
}
// A set of closed, periodic wave bands packed into a normal / crest map.
function ripples(){
  const n=512,field=new Float32Array(n*n);let seed=251;
  const rng=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  for(let band=4;band<=128;band*=2){
    let cells=Float32Array.from({length:band*band},()=>rng()-.5);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      let x=i*band/n,z=j*band/n,a=x|0,b=z|0,c=(a+1)%band,d=(b+1)%band;
      x-=a;z-=b;x=x*x*(3-2*x);z=z*z*(3-2*z);
      const lo=cells[b*band+a]*(1-x)+cells[b*band+c]*x,hi=cells[d*band+a]*(1-x)+cells[d*band+c]*x;
      field[j*n+i]+=((1-z)*lo+z*hi)*Math.pow(band/4,-.84);
    }
  }
  const buf=new Uint8Array(n*n*4);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=i+j*n,a=field[(i+1)%n+j*n]-field[(i+n-1)%n+j*n],b=field[i+(j+1)%n*n]-field[i+(j+n-1)%n*n];
    buf[k*4]=T.MathUtils.clamp(127+a*1860,0,255);
    buf[k*4+1]=T.MathUtils.clamp(127+b*1860,0,255);
    buf[k*4+2]=T.MathUtils.clamp(127+field[k]*150,0,255);buf[k*4+3]=255;
  }
  const map=new T.DataTexture(buf,n,n);map.wrapS=map.wrapT=T.RepeatWrapping;map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;map.magFilter=T.LinearFilter;map.needsUpdate=true;
  return map;
}
// Every water triangle follows the ground's diagonal. Signed depth is
// interpolated on that same triangle, so the edge meets the real bank.
function pondSurface(scene,data,u){
  const positions=[],depths=[],indices=[],basins=[],point=new V();
  for(const p of data.ponds){
    const bounds=new T.Box3();
    for(const k of p.cells){
      const i=depths.length;
      for(const v of [k,k+1,k+2049,k+2050]){
        point.set((v%2049-1024)*1.25,p.level,(Math.floor(v/2049)-1024)*1.25);
        bounds.expandByPoint(point);
        positions.push(point.x,point.y,point.z);
        depths.push(p.level-(data.h[v]/128-64));
      }
      indices.push(i,i+2,i+1,i+1,i+2,i+3);
    }
    basins.push({p,bounds,center:new V(p.x,p.level,p.z),distance:0});
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('bedDepth',new T.Float32BufferAttribute(depths,1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  // Alpha reveals the bed while depth keeps contact shadows on the surface.
  const material=new T.MeshLambertMaterial({transparent:true,depthWrite:true});
  material.onBeforeCompile=s=>{
    Object.assign(s.uniforms,u);
    s.vertexShader='attribute float bedDepth; varying float depthToBed; varying vec3 waterP;\n'+
      s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n waterP=position;depthToBed=bedDepth;');
    s.fragmentShader=pondLib+s.fragmentShader
      .replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
      .replace('#include <opaque_fragment>',pondColor+'\n#include <opaque_fragment>');
  };
  const mesh=new T.Mesh(geo,material);
  mesh.name='Upland ponds';mesh.receiveShadow=true;mesh.renderOrder=4;
  scene.add(mesh);
  return {mesh,basins};
}
export function water(scene,data,light,buffers){
  const mirror=new T.PerspectiveCamera(), vp=new T.Matrix4(),dir=new V();
  mirror.userData.waterReflection=true;
  mirror.userData.heightMap=data.heightMap;
  setDepthMode(mirror,buffers.reversed);
  const rt=new T.WebGLRenderTarget(800,450,{type:buffers.color,depthTexture:new T.DepthTexture(800,450,buffers.depth)});
  const u={reflection:{value:rt.texture},heightAtlas:{value:data.heightMap},waves:{value:ripples()},clock:{value:0},sun:{value:light.solar},moon:{value:light.moon},mirrorVP:{value:vp},gold:{value:0}};
  const mat=new T.MeshLambertMaterial();
  u.night={value:0};
  const sips=Array.from({length:8},()=>new T.Vector4());
  const lastSip=new WeakMap(),drops=[];
  u.sips={value:sips};u.sipCount={value:0};
  function drink(animals,t){
    for(const a of animals){
      const p=a.food;
      if(a.state!=='drink'||!Number.isFinite(p?.edgeX)||t<(lastSip.get(a)||0))continue;
      lastSip.set(a,t+.89+.19*Math.sin(a.id+t));
      drops.push({x:p.edgeX+p.dx*.14,z:p.edgeZ+p.dz*.14,y:p.level||0,t});
    }
    while(drops.length&&(t-drops[0].t>2.36||drops.length>sips.length))drops.shift();
    for(const [i,d] of drops.entries())sips[i].set(d.x,d.z,d.y,t-d.t);
    u.sipCount.value=drops.length;
  }
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,u);
    s.vertexShader='varying vec3 waterP;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n waterP=position;');
    s.fragmentShader=waterLib+s.fragmentShader.replace('#include <shadowmap_pars_fragment>','#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>').replace('#include <opaque_fragment>',waterColor+'\n#include <opaque_fragment>');
  };
  // Shorter triangles keep interpolation stable when crossing the near plane.
  // Concentrate vertices on the island, leaving the open ocean coarse.
  const surface=new T.PlaneGeometry(2,2,192,192).rotateX(-Math.PI*.5);
  const v=surface.attributes.position;
  const extent=x=>Math.sign(x)*(Math.abs(x)*1536+Math.pow(Math.abs(x),10)*10000);
  for(let i=0;i<v.count;i++)v.setXYZ(i,extent(v.getX(i)),0,extent(v.getZ(i)));
  const mesh=new T.Mesh(surface,mat);
  mesh.receiveShadow=true;mesh.renderOrder=5;scene.add(mesh);
  const plane=new T.Plane(),clip=new T.Vector4(),q=new T.Vector4();
  // Two pond catchments can overlap within the 48 m reflection range.
  // Keep separate projections so a second pond entering the frame never
  // takes the mirror away from the first. WebGL allocates targets on use.
  const pools=Array.from({length:2},()=>({
    target:new T.WebGLRenderTarget(400,240,{type:buffers.color,depthTexture:new T.DepthTexture(400,240,buffers.depth)}),
    last:null,area:{value:new T.Vector4(0,0,0,0)},map:{value:null},projection:{value:new T.Matrix4()}
  }));
  const {mesh:ponds,basins}=pondSurface(scene,data,{...u,
    poolA:pools[0].area,poolMapA:pools[0].map,poolVPA:pools[0].projection,
    poolB:pools[1].area,poolMapB:pools[1].map,poolVPB:pools[1].projection});
  const frustum=new T.Frustum(),projection=new T.Matrix4();
  const skip=['Ground cover','Wildlife','Small stones','Riparian grass'].map(name=>scene.getObjectByName(name)).filter(Boolean);
  let frame=0;
  function reflectScene(renderer,cam,level,target,transform){
      mirror.userData.waterLevel=level;
      mirror.position.copy(cam.position);mirror.position.y=2*level-cam.position.y;
      cam.getWorldDirection(dir);dir.y*=-1;
      mirror.lookAt(dir.add(mirror.position));
      mirror.updateMatrixWorld();
      mirror.projectionMatrix.copy(cam.projectionMatrix);
      transform.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
      // Oblique near clip plane discards the submerged side of the terrain.
      plane.setComponents(0,1,0,.035-level).applyMatrix4(mirror.matrixWorldInverse);
      clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
      const e=mirror.projectionMatrix.elements;
      // Unproject the far clip corner. Under reversed Z the near plane
      // is z=w and the far plane is z=0, so row 3 becomes row 4 minus C.
      q.set(Math.sign(clip.x),Math.sign(clip.y),buffers.reversed?0:1,1).applyMatrix4(cam.projectionMatrixInverse);
      const det=clip.dot(q);
      if(det>.001){
        clip.multiplyScalar((buffers.reversed?-1:2)/det);
        e[2]=clip.x;e[6]=clip.y;e[10]=clip.z+(buffers.reversed?-1:1);e[14]=clip.w;
      }
      mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
      mesh.visible=ponds.visible=false;
      const vis=skip.map(o=>o.visible);skip.forEach(o=>o.visible=false);
      renderer.setRenderTarget(target);renderer.render(scene,mirror);renderer.setRenderTarget(null);
      mesh.visible=ponds.visible=true;skip.forEach((o,i)=>o.visible=vis[i]);
  }
  return {
    resize(width,height,quality){
      const f=Math.min([620,940,1400][quality]/width,.8);
      rt.setSize(Math.round(width*f),Math.round(height*f));
      const w=Math.min([300,520,780][quality],width);
      for(const pool of pools)pool.target.setSize(w,Math.max(1,Math.round(height*w/width)));
    },
    update(renderer,cam,t,warmth,quality,force,night,woodland,cinematic){
      if(cinematic)drink(woodland.life.animals,t);
      else u.sipCount.value=0;
      u.night.value=night;
      u.clock.value=t;u.gold.value=warmth;
      const interval=[3,2,1][quality];
      if(++frame%interval===0||force||frame===1)reflectScene(renderer,cam,0,rt,vp);
      let first=null,second=null;
      frustum.setFromProjectionMatrix(projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse),cam.coordinateSystem,buffers.reversed);
      for(const basin of basins){
        const d=basin.center.distanceToSquared(cam.position);
        if(d>=48*48||cam.position.y<=basin.p.level||!frustum.intersectsBox(basin.bounds))continue;
        basin.distance=d;
        if(!first||d<first.distance){second=first;first=basin;}
        else if(!second||d<second.distance)second=basin;
      }
      // Retain a visible pond's slot across distance ties and camera turns.
      if((first&&first===pools[1].last)||(second&&second===pools[0].last)){
        const saved=first;first=second;second=saved;
      }
      for(let i=0;i<2;i++){
        const pool=pools[i],basin=i?second:first;
        if(!basin){pool.area.value.w=0;pool.last=null;continue;}
        const {x,z,level}=basin.p;
        pool.area.value.set(x,level,z,1-T.MathUtils.smoothstep(Math.sqrt(basin.distance),26,48));
        if(i&&first?.p.level===level){
          pool.map.value=pools[0].map.value;
          pool.projection.value.copy(pools[0].projection.value);
          pool.last=null;
          continue;
        }
        if(basin!==pool.last||force||(frame+1)%interval===0){
          reflectScene(renderer,cam,level,pool.target,pool.projection.value);
          pool.map.value=pool.target.texture;
        }
        pool.last=basin;
      }
    }
  };
}
const drinkWaves=`
uniform vec4 sips[8];
uniform int sipCount;
vec2 rings(vec3 p){
  vec2 n=vec2(0.);
  for(int i=0;i<8;i++){
    if(i>=sipCount)break;
    vec4 drop=sips[i];
    if(abs(drop.z-p.y)>.04)continue;
    vec2 delta=p.xz-drop.xy;
    float r=max(.001,length(delta));
    float t=drop.w;
    float q=(r-.58*t);
    float attenuation=exp(-33.*q*q-1.4*r)*smoothstep(.0,.17,t)*(1.-smoothstep(1.3,2.36,t));
    n+=(delta/r)*sin(62.*q)*attenuation;
  }
  return n;
}
`;
const pondLib=drinkWaves+`
varying float depthToBed;
varying vec3 waterP;
uniform sampler2D waves,poolMapA,poolMapB;
uniform vec3 sun,moon;
uniform float clock,gold,night;
uniform vec4 poolA,poolB;
uniform mat4 poolVPA,poolVPB;
vec3 pondReflection(sampler2D imageMap,mat4 transform,vec2 slope){
  vec4 proj=transform*vec4(waterP,1.);
  vec2 uv=.5+.5*proj.xy/proj.w+slope*vec2(.018,.033);
  return texture2D(imageMap,clamp(uv,.001,.999)).rgb;
}
`;
const pondColor=`
 if(depthToBed<=0.) discard;
 vec3 viewDir=normalize(cameraPosition-waterP);
 vec2 p=waterP.xz;
 vec3 a=texture2D(waves,p*vec2(.113,.226)-clock*vec2(.017,.024)).rgb-.5;
 vec3 b=texture2D(waves,p.yx*.071+clock*vec2(.008,.016)).rgb-.5;
 vec3 c=texture2D(waves,p*.42-clock*vec2(.019,-.021)).rgb-.5;
 vec2 ripple=a.xy+b.yx*.83+c.xy*.46+1.63*rings(waterP);
 vec3 N=normalize(vec3(ripple.x*.125,1.,ripple.y*.132));
 float grazing=1.-clamp(dot(viewDir,N),0.,1.);
 float fresnel=.12+.85*pow(grazing,3.4);
 float light=mix(.52,1.,getShadowMask());
 float dep=max(0.,depthToBed+.056*a.z+.038*b.z);
 vec3 pool=mix(vec3(.166,.232,.115),vec3(.011,.097,.088),smoothstep(.02,.76,dep));
 pool*=light*(1.+.23*b.z+.16*a.z);
 vec3 sky=mix(vec3(.41,.62,.79),vec3(.096,.263,.44),viewDir.y);
 sky=mix(sky,vec3(.091,.155,.077),.79*smoothstep(.44,.99,grazing));
 vec3 env=sky*mix(vec3(1.),vec3(1.19,.79,.54),gold)*mix(vec3(1.),vec3(.04,.072,.144),night);
 if(poolA.w>0.&&distance(waterP,poolA.xyz)<12.){
   env=mix(env,pondReflection(poolMapA,poolVPA,ripple),poolA.w);
 }else if(poolB.w>0.&&distance(waterP,poolB.xyz)<12.){
   env=mix(env,pondReflection(poolMapB,poolVPB,ripple),poolB.w);
 }
 float spec=clamp(dot(N,normalize(viewDir+sun)),0.,1.);
 float glow=clamp(dot(N,normalize(viewDir+moon)),0.,1.);
 pool*=mix(vec3(1.),vec3(.065,.112,.217),night);
 outgoingLight=mix(pool,env,fresnel);
 outgoingLight+=vec3(1.,.91,.72)*light*(1.-night)*smoothstep(.01,.18,sun.y)*(3.9*pow(spec,1360.)+.31*pow(spec,154.));
 outgoingLight+=vec3(.51,.74,1.)*light*night*smoothstep(.02,.13,moon.y)*pow(glow,851.);
 diffuseColor.a=smoothstep(0.,.045,depthToBed)*mix(.14+.78*fresnel,.992,1.-exp(-dep*4.2));
`;
const waterLib=drinkWaves+`
varying vec3 waterP;
uniform highp sampler2D heightAtlas;
uniform sampler2D reflection,waves;
uniform vec3 sun,moon;
uniform float clock,gold,night;
uniform mat4 mirrorVP;
float bottom(vec2 p){
  vec2 s=p*.8+1024.;
  vec2 i=floor(s),f=fract(s);
  vec2 u=(i+.5)/2049.;
  vec2 d=vec2(1./2049.,0.);
  float a=texture2D(heightAtlas,u).r,b=texture2D(heightAtlas,u+d.xy).r,c=texture2D(heightAtlas,u+d.yx).r,h=texture2D(heightAtlas,u+d.xx).r;
  return f.x+f.y<1.?a+(b-a)*f.x+(c-a)*f.y:h+(c-h)*(1.-f.x)+(b-h)*(1.-f.y);
}
`;
const waterColor=`
 vec3 E=cameraPosition-waterP;
 float dist=length(E);
 E/=dist;
 vec2 p=waterP.xz;
 float dep=max(.0,-bottom(p));
 float t=clock;
 vec3 na=texture2D(waves,p*vec2(.046,.083)-t*vec2(.018,.023)).rgb-.5;
 vec3 nb=texture2D(waves,mat2(.89,.46,-.46,.89)*p*.028+t*vec2(.012,-.013)).rgb-.5;
 vec3 nc=texture2D(waves,p*.005-t*vec2(.006,.002)).rgb-.5;
 vec3 nd=texture2D(waves,p.yx*.21-t*vec2(.034,.05)).rgb-.5;
 vec2 ripple=na.xy+nb.xy+nd.yx*.54+nc.xy*.68+1.4*rings(waterP);
 vec3 N=normalize(vec3(ripple.x*.189,1.,ripple.y*.167));
 float grazing=1.-max(0.,dot(E,N));
 float fresnel=.105+.86*pow(grazing,3.3);
 vec4 proj=mirrorVP*vec4(waterP,1.);
 vec2 reflUV=.5+proj.xy*.5/proj.w;
 vec2 warp=ripple*vec2(.019,.038)*(.58+.4*exp(-.004*dist));
 vec3 reflected=texture2D(reflection,clamp(reflUV+warp,.001,.999)).rgb;
 float sunlight=smoothstep(-.034,.102,sun.y);
 float moonlight=smoothstep(.71,1.,night)*smoothstep(0.,.15,moon.y);
 float light=mix(1.,getShadowMask(),max(sunlight,moonlight));
 vec3 deep=vec3(.012,.071,.112);
 vec3 cyan=vec3(.014,.235,.247);
 vec3 base=mix(cyan,deep,1.-exp(-dep*.187));
 base=mix(base,vec3(.22,.315,.226),exp(-dep*1.05));
 base*=1.+.115*na.z+.091*nb.z+.107*nc.z;
 base*=.45+.55*light;
 float wave=na.b+nb.b+.5*nc.b;
 float foam=1.-smoothstep(.15,.86,dep+.21*sin(t*1.41+p.x*.27+wave*4.)+.56*wave);
 float lace=smoothstep(.12,.38,.49*wave+nd.b+.27*sin(t*1.85+dep*6.+5.*wave));
 float glint=max(0.,dot(N,normalize(E+sun)));
 float source=(pow(glint,1080.)*3.4+pow(glint,126.)*.28)*light*sunlight;
 outgoingLight=mix(base,reflected,fresnel);
 outgoingLight+=vec3(1.,.85,.59)*source;
 outgoingLight=mix(outgoingLight,vec3(.73,.84,.79)*(.48+.52*light),clamp(foam*(.12+.85*lace),0.,1.));
 outgoingLight*=mix(vec3(1.),vec3(1.,.8,.72),gold);
 if(night>0.){
   vec3 midnight=base*vec3(.068,.123,.235);
   vec3 lunar=mix(midnight,reflected,.21+.75*pow(grazing,2.4));
   float sparkle=max(0.,dot(N,normalize(E+moon)));
   lunar+=vec3(.55,.76,1.)*light*moonlight*(pow(sparkle,1320.)*1.6+pow(sparkle,195.)*.102);
   lunar=mix(lunar,vec3(.065,.122,.193)*(.4+.6*light),clamp(foam*(.09+.77*lace),0.,1.));
   outgoingLight=mix(outgoingLight,lunar,night);
 }
`;
