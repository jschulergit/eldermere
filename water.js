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
export function water(scene,data,light,buffers){
  const mirror=new T.PerspectiveCamera(), vp=new T.Matrix4(),dir=new V();
  setDepthMode(mirror,buffers.reversed);
  const rt=new T.WebGLRenderTarget(800,450,{type:buffers.color,depthTexture:new T.DepthTexture(800,450,buffers.depth)});
  const u={reflection:{value:rt.texture},heightAtlas:{value:data.heightMap},waves:{value:ripples()},clock:{value:0},sun:{value:light.solar},moon:{value:light.moon},mirrorVP:{value:vp},gold:{value:0}};
  const mat=new T.MeshLambertMaterial();
  u.night={value:0};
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
  const skip=['Ground cover','Wildlife','Small stones','Riparian grass'].map(name=>scene.getObjectByName(name)).filter(Boolean);
  let frame=0;
  return {
    resize(width,height,quality){
      const f=Math.min([620,940,1400][quality]/width,.8);
      rt.setSize(Math.round(width*f),Math.round(height*f));
    },
    update(renderer,cam,t,warmth,quality,force,night){
      u.night.value=night;
      u.clock.value=t;u.gold.value=warmth;
      if(++frame%[3,2,1][quality]&&!force&&frame>1)return;
      mirror.position.copy(cam.position);mirror.position.y*=-1;
      cam.getWorldDirection(dir);dir.y*=-1;
      mirror.lookAt(dir.add(mirror.position));
      mirror.updateMatrixWorld();
      mirror.projectionMatrix.copy(cam.projectionMatrix);
      vp.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
      // Oblique near clip plane discards the submerged side of the terrain.
      plane.setComponents(0,1,0,.035).applyMatrix4(mirror.matrixWorldInverse);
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
      mesh.visible=false;
      const vis=skip.map(o=>o.visible);skip.forEach(o=>o.visible=false);
      renderer.setRenderTarget(rt);renderer.render(scene,mirror);renderer.setRenderTarget(null);
      mesh.visible=true;skip.forEach((o,i)=>o.visible=vis[i]);
    }
  };
}
const waterLib=`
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
 vec2 ripple=na.xy+nb.xy+nd.yx*.54+nc.xy*.68;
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
