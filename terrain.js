import * as T from 'three';
import {loadTexture,loadLayerSet} from './textures.js';
import {lightField} from './lamps.js';
import {towns} from './routes.js';
import {adaptiveEarth,terrainLayers,terrainMaterial} from './relief.js';

const N=2049, STEP=1.25, R=1280, C=128, COUNT=16;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const loadBytes=async path=>{
  let res=await fetch('assets/'+path);
  if(!res.ok)throw Error(path+' could not be loaded');
  return res.arrayBuffer();
};
export async function texture(name, tiled=true, srgb=false){
  return loadTexture(name,{tiled,srgb,anisotropy:tiled?4:1});
}
function pixels(tex){
  const c=document.createElement('canvas');c.width=c.height=N;
  let ctx=c.getContext('2d');ctx.drawImage(tex.image,0,0);
  let buf=ctx.getImageData(0,0,N,N).data;c.width=c.height=1;return buf;
}
export async function landData(nativeTerrain=false){
  const [raw,biomes,baseCover,seeds,lanes]=await Promise.all([loadBytes('isle.bin'),texture('biomes.png',false),texture('cover.png',false),loadBytes('trees.bin'),texture('lanes.png',false)]);
  const h=new Uint16Array(raw),trees=[],b=pixels(biomes),m=pixels(baseCover),survey=pixels(lanes);
  // The two low channels hold a 16-bit elevation override in isle.bin units.
  // Grade the ground before sampling trees, the coastline, shadows or water.
  // The red channel records distance across the lane, with 1 for clearance
  // only and 2 for a town or bridge footprint. Preserve the original trails.
  for(let i=0,k=0;i<h.length;i++,k+=4){
    const bed=survey[k+1]*256+survey[k+2],road=survey[k];
    if(bed)h[i]=bed;
    m[k+3]=road;
    if(road>=2){
      m[k]=road===2?0:m[k]*(1-T.MathUtils.smoothstep(road,64,116));
      m[k+1]=0;
      b[k+1]*=.2;b[k+2]=Math.max(223,b[k+2]);
    }
  }
  // Keep grass out of paved courts and doorways, including the narrow
  // bands between multiple intersecting cart tracks.
  for(const {x,z,size} of towns){
    const r=size==='small'?20:26;
    for(let j=Math.floor((z-r)*.8+1024);j<=Math.ceil((z+r)*.8+1024);j++)
    for(let i=Math.floor((x-r)*.8+1024);i<=Math.ceil((x+r)*.8+1024);i++)m[4*(i+N*j)]=0;
  }
  // Rock contacts edit the blue channel in this same byte array. Both
  // native surveys can read it directly. Only WebGL needs an image.
  if(nativeTerrain)biomes.dispose();
  else{
    const painted=document.createElement('canvas');painted.width=painted.height=N;
    painted.getContext('2d').putImageData(new ImageData(b,N,N),0,0);
    biomes.image=painted;biomes.needsUpdate=true;
  }
  const cover=new T.DataTexture(new Uint8Array(m.buffer),N,N);
  cover.generateMipmaps=true;cover.magFilter=T.LinearFilter;cover.minFilter=T.LinearMipmapLinearFilter;cover.needsUpdate=true;
  baseCover.dispose();lanes.dispose();
  function heightAt(x,z){
    let u=x*.8+1024,v=z*.8+1024;
    if(u<0||v<0||u>=2048||v>=2048)return -38;
    let i=u|0,j=v|0,k=i+N*j;u-=i;v-=j;
    return (u+v<1 ? (1-u-v)*h[k]+u*h[k+1]+v*h[k+N] :
      (u+v-1)*h[k+N+1]+(1-u)*h[k+N]+(1-v)*h[k+1])/128-64;
  }
  function surfaceAt(x,z){
    const k=4*((x*.8+1024.5|0)+N*(z*.8+1024.5|0)),y=heightAt(x,z);
    return {y,grass:y<.35?0:m[k]/255,tint:b[k]/255};
  }
  const data=new Float32Array(seeds),types=['pine','oak','gold'];
  for(let i=0;i<data.length;i+=5){
    const x=data[i],z=data[i+1];
    if(m[4*((x*.8+1024.5|0)+N*(z*.8+1024.5|0))+3])continue;
    trees.push({x,z,y:heightAt(x,z),h:data[i+2],type:types[data[i+3]],seed:data[i+4]});
  }
  let heightMap=null;
  if(!nativeTerrain){
    heightMap=new T.DataTexture(Float32Array.from(h,n=>n/128-64),N,N,T.RedFormat,T.FloatType);
    heightMap.magFilter=heightMap.minFilter=T.NearestFilter;heightMap.needsUpdate=true;
  }
  const trailAt=(x,z)=>{
    const k=4*((x*.8+1024.5|0)+N*(z*.8+1024.5|0));
    return m[k+3]?1:m[k+2]/255;
  };
  return {h,biomes:nativeTerrain?null:biomes,biomePixels:b,nativeTerrain,cover,trees,surfaceAt,heightAt,heightMap,trailAt};
}
// The coastline is independent of distance. Mixed cells keep the same
// full-resolution triangles used to sample the depth of the water. Completely
// submerged cells never reach the rasterizer. Split the boundary of each
// coarse cell to meet fine neighbours, including along every tile edge.
const pitch=C+1;
let fullIndex,scratch;
function prepareIndices(){
  if(fullIndex)return;
  const buf=new Uint16Array(C*C*6);
  for(let z=0,i=0;z<C;z++)for(let x=0;x<C;x++){
    const a=z*pitch+x;
    buf[i++]=a;buf[i++]=a+pitch;buf[i++]=a+1;
    buf[i++]=a+1;buf[i++]=a+pitch;buf[i++]=a+pitch+1;
  }
  fullIndex=new T.BufferAttribute(buf,1);
  scratch=new Uint16Array(C*C*6);
}
function gridIndex(level,pos,min,wet){
  if(level===0&&min>0)return fullIndex;
  const s=1<<level,n=C/s,bands=new Uint8Array(n*n);
  let i=0;
  const y=a=>pos[a*3+1];
  function face(a,b,c){
    if(y(a)<=0&&y(b)<=0&&y(c)<=0)return;
    scratch[i++]=a;scratch[i++]=b;scratch[i++]=c;
  }
  if(min>0&&!wet)bands.fill(1);
  else for(let j=0;j<n;j++)for(let k=0;k<n;k++){
    let above=false,below=false;
    const a=(j*pitch+k)*s;
    for(let r=0;r<=s;r++)for(let x=0;x<=s;x++){
      const id=a+r*pitch+x;
      if(y(id)>0)above=true;else below=true;
      if(wet&&wet[id])below=true;
    }
    bands[j*n+k]=above?(below?2:1):0;
  }
  for(let j=0;j<n;j++)for(let k=0;k<n;k++){
    const idx=j*n+k,kind=bands[idx];
    if(!kind)continue;
    const a=(j*pitch+k)*s,b=a+s,c=a+s*pitch,d=c+s;
    if(s===1||kind===2){
      for(let r=0;r<s;r++)for(let x=0;x<s;x++){
        const u=a+pitch*r+x;
        face(u,u+pitch,u+1);face(u+1,u+pitch,u+pitch+1);
      }
      continue;
    }
    const left=k===0||bands[idx-1]===2,right=k===n-1||bands[idx+1]===2;
    const top=j===0||bands[idx-n]===2,bottom=j===n-1||bands[idx+n]===2;
    if(!left&&!right&&!top&&!bottom){face(a,c,b);face(b,c,d);continue;}
    const mid=(a+d)/2;
    for(let t=0;t<s;t++){
      if(left)face(mid,a+t*pitch,a+(t+1)*pitch);
      if(right)face(mid,d-t*pitch,d-(t+1)*pitch);
      if(top)face(mid,b-t,b-t-1);
      if(bottom)face(mid,c+t,c+t+1);
    }
    if(!left)face(mid,a,c);
    if(!right)face(mid,d,b);
    if(!top)face(mid,b,a);
    if(!bottom)face(mid,c,d);
  }
  return new T.BufferAttribute(scratch.slice(0,i),1);
}
export async function terrainMaps(){
  const layers=['leafy_grass','seaside_rock','rock_ground','aerial_grass_rock','coast_sand_rocks_02'];
  const [colors,normals,surface]=await Promise.all([
    loadLayerSet(layers.map(id=>id+'_diff.jpg')),
    loadLayerSet(layers.map(id=>id+'_nor_gl.jpg')),
    texture('earth/surface.webp')
  ]);
  const maps=layers.flatMap((_,i)=>[colors[i],normals[i]]);
  maps.surface=surface;
  return maps;
}
export function terrain(scene,data,maps,bark){
  if(data.nativeTerrain){
    // Native rendering supplies its own indexed patch lattice, but the
    // contact field and loose stones are shared with the compatibility path.
    const detail=adaptiveEarth(scene,data,maps,null,null,null,null,bark);
    return {maps,update(camera){detail(camera,3);}};
  }
  prepareIndices();
  const uniforms={biomeAtlas:{value:data.biomes},coverAtlas:{value:data.cover}};
  const mat=terrainMaterial();
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,terrainLayers(uniforms,maps));
    shader.vertexShader='attribute float bank; varying float damp; centroid varying vec3 geoP;varying vec3 geoN;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n geoP=position;geoN=normal;damp=bank;');
    shader.fragmentShader=geoLib+shader.fragmentShader
      .replace('#include <map_fragment>',geoMix)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=mix(.89,mix(.77,.84,soilBare),soilNear*(1.-rockCover))+surfaceRoughness;')
      .replace('#include <normal_fragment_maps>','normal = normalize(mat3(viewMatrix)*worldN);');
  };
  lightField(mat);
  const tiles=[],h=data.h;
  const dry=new T.Uint8BufferAttribute(new Uint8Array(pitch*pitch),1,true);
  for(let j=0;j<COUNT;j++)for(let i=0;i<COUNT;i++){
    const g=new T.BufferGeometry(),n=(C+1)*(C+1)*3;
    let wet=null;
    let pos=new Float32Array(n),nor=new Int16Array(n),p=0,min=512,max=-100;
    for(let v=0;v<=C;v++){
      const z=v+C*j;
      for(let u=0;u<=C;u++){
        const x=u+C*i,k=z*N+x,y=h[k]/128-64;
        if(data.pondMask[k]){
          wet??=new Uint8Array(pitch*pitch);
          wet[v*pitch+u]=data.pondMask[k];
        }
        pos[p]=x*STEP-R;pos[p+1]=y;pos[p+2]=z*STEP-R;
        min=Math.min(min,y);max=Math.max(max,y);
        const a=h[k-(x>0?1:0)]-h[k+(x<N-1?1:0)],b=h[k-(z>0?N:0)]-h[k+(z<N-1?N:0)];
        const l=32767/Math.sqrt(a*a+b*b+320*320);
        nor[p]=l*a;nor[p+1]=l*320;nor[p+2]=l*b;p+=3;
      }
    }
    g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('normal',new T.BufferAttribute(nor,3,true));
    if(max<=0)continue;
    g.setAttribute('bank',wet?new T.Uint8BufferAttribute(wet,1,true):dry);
    const indices=[0,1,2,3].map(level=>gridIndex(level,pos,min,wet));
    g.setIndex(indices[2]);
    const mesh=new T.Mesh(g,mat);mesh.receiveShadow=mesh.castShadow=true;
    const cx=(i+.5)*160-R,cz=(j+.5)*160-R;
    g.boundingSphere=new T.Sphere(new T.Vector3(cx,(min+max)/2,cz),Math.hypot(114,(max-min)/2));
    scene.add(mesh);
    tiles.push({cx,cz,mesh,indices});
  }
  const detail=adaptiveEarth(scene,data,maps,uniforms,geoLib,geoMix,lightField,bark);
  function update(camera,quality){
    const pos=camera.position;
    for(let k=0;k<tiles.length;k++){
      let t=tiles[k],d=Math.hypot(pos.x-t.cx,pos.z-t.cz,Math.max(0,pos.y-300)*.32)/(quality===0?.77:quality===2?1.3:quality===3?2:1);
      t.mesh.geometry.setIndex(t.indices[d<255?0:d<518?1:d<1050?2:3]);
    }
    detail(camera,quality,tiles);
  }
  return {update,maps};
}
const geoLib=`
uniform sampler2D biomeAtlas,coverAtlas;
uniform highp sampler2D sedimentAtlas;
// The upper quadrants hold occlusion, roughness and height for grass and
// gravel. Carry unwrapped derivatives across repeat seams. Keep the filter
// footprint inside its quadrant even when the view is nearly horizontal.
vec3 groundScan(vec2 q,vec2 offset,vec2 du,vec2 dv){
  vec2 pad=clamp(abs(du)+abs(dv),vec2(.0005),vec2(.06));
  vec2 st=offset+.5*clamp(fract(q),pad,1.-pad);
  return textureGrad(sedimentAtlas,st,.5*du,.5*dv).rgb;
}
vec3 groundPair(vec2 q,float path,vec2 dx,vec2 dy){
  vec3 grass=vec3(0.);vec3 stone=vec3(0.);
  if(path<1.){grass=groundScan(q*.37,vec2(0.),dx*.37,dy*.37);}
  if(path>0.){stone=groundScan(q*.24,vec2(.5,0.),dx*.24,dy*.24);}
  return mix(grass,stone,path);
}
// Intersect the eye ray with the scanned surface. Colour and normals use the same hit, including on the road verge.
vec2 groundHit(vec2 xz,vec2 ray,float path,vec2 dx,vec2 dy){
  float mid=mix(.370,.357,path);
  float stride=1./9.;
  float last=0.;
  for(int i=0;i<=9;i++){
    float t=float(i)*stride;
    float h=groundPair(xz+ray*(.5-t),path,dx,dy).b;
    float gap=clamp(.5-1.85*(h-mid),0.,1.)-t;
    if(gap<=0.){
      float hit=t-stride*clamp(-gap/max(.0001,last-gap),0.,1.);
      return xz+ray*(.5-max(0.,hit));
    }
    last=gap;
  }
  return xz;
}
uniform highp sampler2DArray earthColour,earthNormal;
centroid varying vec3 geoP;
varying float damp;
varying vec3 geoN;
vec3 soilColour(float layer,vec2 uv){return texture(earthColour,vec3(uv,layer)).rgb;}
vec2 soilNormal(float layer,vec2 uv){return texture(earthNormal,vec3(uv,layer)).rg-.5;}
// The gravel scan has a measured tilt. Centre it before dividing by Z so
// that a flat road has no preferred lighting direction. These scans upload
// top row first, hence the minus sign on the green-to-world-Z component.
vec2 groundSlope(vec3 scan,vec2 centre){
  return (scan.rg-centre)*vec2(2.,-2.)/max(.60,2.*scan.b-1.);
}
// Recover a world-space slope for the shallow depressions in the lane.
// Differentiating the smooth coverage preserves their direction on bends.
vec2 trackSlope(vec2 dx,vec2 dy,float track){
  float det=dx.x*dy.y-dx.y*dy.x;
  vec2 slope=dFdx(track)*vec2(dy.y,-dy.x)+dFdy(track)*vec2(-dx.y,dx.x);
  return slope*(.037*sign(det)/max(abs(det),1.e-11));
}
vec3 tri(float layer, vec3 p, vec3 w) {
 return soilColour(layer,p.zy)*w.x+soilColour(layer,p.xz)*w.y+soilColour(layer,p.xy)*w.z;
}
vec3 triN(float layer,vec3 p,vec3 w) {
 vec2 a=soilNormal(layer,p.zy);
 vec2 b=soilNormal(layer,p.xz);
 vec2 c=soilNormal(layer,p.xy);
 return vec3(0.,-a.y,a.x)*w.x+vec3(b.x,0.,-b.y)*w.y+vec3(c.x,-c.y,0.)*w.z;
}
`;
const geoMix=`
 // The water shader still uses the complete hydrographic height texture.
 // Only exposed land contributes colour and hardware depth.
 if(geoP.y<=0.) discard;
 vec3 N=normalize(geoN);
 vec2 tileUV=(geoP.xz*.8+1024.5)/2049.;
 vec3 bi=texture2D(biomeAtlas,tileUV).rgb;
 vec4 cv=texture2D(coverAtlas,tileUV);
 vec3 weight=pow(abs(N),vec3(5.));weight/=dot(weight,vec3(1.));
 vec2 gp=geoP.xz;float vdist=length(geoP-cameraPosition);
 vec2 gpDX=dFdx(gp),gpDY=dFdy(gp);
 float footprint=max(length(gpDX),length(gpDY));
 float soilNear=(1.-smoothstep(16.,72.,vdist))*smoothstep(.39,.81,N.y);
 float exposed=soilNear*smoothstep(.9,2.7,geoP.y);
 vec3 viewRay=normalize(cameraPosition-geoP);
 float facingEye=dot(viewRay,N);
 float trace=exposed*(1.-smoothstep(4.,14.,vdist))*(1.-smoothstep(.006,.018,footprint))*
   (1.-smoothstep(.18,.68,bi.g))*smoothstep(.12,.4,facingEye);
 if(trace>.001){
   float lane=max(smoothstep(.07,.85,cv.b),smoothstep(.29,.53,cv.a));
   vec2 ray=(viewRay.xz-N.xz*facingEye)*(mix(.042,.052,lane)*trace/max(.32,facingEye));
   gp=groundHit(gp,ray,lane,gpDX,gpDY);
 }
 vec2 um=gp*.062+sin(gp.yx*.11)*.038;
 vec3 broad=soilColour(3.,um);
 vec3 fine=textureGrad(earthColour,vec3(gp*.37,0.),gpDX*.37,gpDY*.37).rgb;
 float contrast=(broad.g-.38)*.35+(fine.g-.51)*.43;
 float tint=clamp(bi.r+contrast*.58,0.,1.);
 float stone=smoothstep(.05,.94,bi.g+contrast*1.24);
 float sand=1.-smoothstep(.35,2.58,geoP.y+contrast*3.);
 float path=smoothstep(.07,.85,cv.b+contrast*.84);
 float road=smoothstep(.29,.53,cv.a+contrast*.36);
 path=max(path,road);
 vec3 leaf=mix(vec3(.28,.37,.165),vec3(.475,.515,.197),min(tint*2.,1.));
 leaf=mix(leaf,vec3(.72,.585,.265),max(tint*2.-1.,0.));
 leaf*=clamp((fine.g*1.09+broad.g*.90+.093),.5,1.6);
 leaf+=vec3(.113,.062,.004)*cv.g;
 vec3 gravel=textureGrad(earthColour,vec3(gp*.24,2.),gpDX*.24,gpDY*.24).rgb;
 vec3 coast=soilColour(4.,gp*.059);
 vec3 cliff=tri(1.,geoP*.081,weight)*1.04;
 vec3 uplift=vec3(geoP.x,geoP.y+geoP.x*.32+sin(geoP.z*.037)*5.,geoP.z);
 vec3 strata=tri(4.,uplift*vec3(.014,.031,.014),weight);
 float sediment=tri(1.,geoP*.008,weight).g;
 cliff=cliff*vec3(1.,1.075,1.15)+.46*strata;
 cliff=cliff*(.6+gravel.g*.37+sediment*1.22)+vec3(.028);
 float snow=smoothstep(190.,236.,geoP.y+104.*(N.y-.63)+contrast*84.+(bi.r-.5)*72.+(sediment-.26)*128.);
 cliff=mix(cliff,vec3(.93,.945,1.)*(.81+.4*gravel.g),snow);
 vec3 beach=(gravel*vec3(1.,1.,.91)+coast*.66)*mix(.6,1.19,smoothstep(.06,1.14,geoP.y));
 vec3 trail=(gravel*vec3(1.26,1.14,.94)+broad*.25);
 // A broken grass crown between wheel ruts, compacted stone and pale dust.
 float edge=abs(cv.a-.786+.027*(fine.g-.41));
 float rut=(1.-smoothstep(.017,.072,edge))*road;
 float crown=smoothstep(.865,.98,cv.a)*smoothstep(.41,.64,broad.g);
 vec3 travel=gravel*vec3(1.39,1.15,.89)+vec3(.084,.064,.04)+contrast*.19;
 travel=mix(travel,leaf,.45*crown)*(1.-.185*rut);
 trail=mix(trail,travel,road);
 vec3 albedo=mix(mix(mix(leaf,beach,sand),cliff,stone),trail,path);
 // Saturated soil darkens near the water. Break up the drying edge with
 // the existing high-frequency grass and gravel textures.
 float silt=smoothstep(.24,.98,damp+.87*contrast);
 vec3 earth=gravel*vec3(1.03,.88,.71)+broad*vec3(.25,.24,.12);
 albedo=mix(albedo,earth*(1.-.38*damp),silt);
 path=max(path,silt);
 // Use the same projection as the colour of each ground layer. Leave the
 // grassy crown between wheel marks, with smoother compacted gravel inside.
 float rockCover=stone*(1.-path);
 float soilBare=max(sand,path*(1.-.45*crown*road));
 vec2 gravelCentre=vec2(.472,.486);
 vec2 bn=groundSlope(textureGrad(earthNormal,vec3(gp*.37,0.),gpDX*.37,gpDY*.37).rgb,vec2(.5));
 vec2 pn=groundSlope(textureGrad(earthNormal,vec3(gp*.24,2.),gpDX*.24,gpDY*.24).rgb,gravelCentre);
 vec2 rn=groundSlope(texture(earthNormal,vec3(um,3.)).rgb,vec2(.5));
 vec2 turf=bn*mix(.43,2.42,exposed)+rn*mix(.39,.56,exposed);
 vec2 gritSlope=pn*mix(.58,1.93,exposed)*(1.-.22*rut);
 vec2 surfaceSlope=mix(turf,gritSlope,soilBare);
 float wheel=1.-smoothstep(.017,.072,abs(cv.a-.786));
 surfaceSlope+=trackSlope(gpDX,gpDY,wheel)*road*soilNear;
 vec3 cliffNormal=triN(1.,geoP*.081,weight)*1.65+
   triN(4.,uplift*vec3(.014,.031,.014),weight)+triN(1.,geoP*.008,weight)*.88;
 // Fine grit and leaf litter use different texel scales from the broad
 // strata. Fade only their high frequencies, so they cannot swim at range.
 float surfaceRoughness=0.;
 float closeDetail=(1.-smoothstep(5.,36.,vdist))*(1.-smoothstep(.009,.046,footprint));
 if(closeDetail>0.){
   mat2 twist=mat2(.8,.6,-.6,.8);
   vec2 local=twist*gp*1.43;
   vec2 du=twist*gpDX*1.43,dv=twist*gpDY*1.43;
   vec3 grit=textureGrad(earthColour,vec3(local,2.),du,dv).rgb;
   vec3 grassDetail=textureGrad(earthColour,vec3(local*.69,0.),du*.69,dv*.69).rgb;
   vec2 gritN=groundSlope(textureGrad(earthNormal,vec3(local,2.),du,dv).rgb,gravelCentre);
   vec2 blades=groundSlope(textureGrad(earthNormal,vec3(local*.69,0.),du*.69,dv*.69).rgb,vec2(.5));
   surfaceSlope+=transpose(twist)*mix(blades*.94,gritN*.66,soilBare)*closeDetail;
   float weightSoil=exposed*closeDetail*(1.-rockCover);
   if(weightSoil>.001){
     vec2 k=vec2(.008,0.);
     vec2 ridgeSlope=vec2(
       groundPair(gp-k.xy,soilBare,gpDX,gpDY).b-groundPair(gp+k.xy,soilBare,gpDX,gpDY).b,
       groundPair(gp-k.yx,soilBare,gpDX,gpDY).b-groundPair(gp+k.yx,soilBare,gpDX,gpDY).b);
     surfaceSlope+=ridgeSlope*mix(2.60,2.05,soilBare)*weightSoil;
     vec3 scan=groundPair(gp,soilBare,gpDX,gpDY);
     float ridge=scan.b-mix(.370,.357,soilBare);
     float cavity=scan.r-mix(.740,.412,soilBare);
     float poreLight=clamp((.97-.20*soilBare)*cavity+1.32*ridge,-.51,.37);
     float grain=mix(grassDetail.g-.515,grit.g-.414,soilBare);
     surfaceRoughness=weightSoil*clamp(-.12-.38*ridge-.17*grain,-.22,.08);
     albedo*=sqrt(1.+weightSoil*poreLight);
   }
   vec3 stoneDetail=tri(1.,geoP*.83,weight);
   cliffNormal+=triN(1.,geoP*.83,weight)*1.13*closeDetail;
   float relief=mix(mix(grassDetail.g-.515,grit.g-.414,soilBare),stoneDetail.g-.255,rockCover);
   albedo*=clamp(1.+closeDetail*.67*relief,.73,1.35);
 }
 // Project the slope into the sloping hillside's tangent frame. Bound
 // extreme texels smoothly so an isolated chip cannot flash near grazing.
 surfaceSlope*=inversesqrt(1.+.29*dot(surfaceSlope,surfaceSlope));
 vec3 earthTangent=normalize(vec3(max(.005,N.y),-N.x,0.));
 vec3 soilDetail=earthTangent*surfaceSlope.x+cross(earthTangent,N)*surfaceSlope.y;
 vec3 worldN=normalize(N+mix(soilDetail,cliffNormal,rockCover));
 float shade=clamp(bi.b,.16,1.);
 shade*=clamp(1.+.36*exposed*(1.-rockCover)*dot(worldN-N,vec3(.66,.55,-.51)),.67,1.25);
 diffuseColor.rgb=pow(max(albedo,vec3(.01)),vec3(2.17))*shade;
`;
