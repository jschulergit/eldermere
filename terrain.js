import * as T from 'three';
import {lightField} from './lamps.js';
import {towns} from './routes.js';

const N=2049, STEP=1.25, R=1280, C=128, COUNT=16;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const loadBytes=async path=>{
  let res=await fetch('assets/'+path);
  if(!res.ok)throw Error(path+' could not be loaded');
  return res.arrayBuffer();
};
export async function texture(name, tiled=true, srgb=false){
  const t=await new T.TextureLoader().loadAsync('assets/'+name);
  t.flipY=false;
  if(tiled)t.wrapS=t.wrapT=T.RepeatWrapping;
  t.anisotropy=tiled?4:1;
  if(srgb)t.colorSpace=T.SRGBColorSpace;
  return t;
}
function pixels(tex){
  const c=document.createElement('canvas');c.width=c.height=N;
  let ctx=c.getContext('2d');ctx.drawImage(tex.image,0,0);
  let buf=ctx.getImageData(0,0,N,N).data;c.width=c.height=1;return buf;
}
export async function landData(){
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
  const painted=document.createElement('canvas');painted.width=painted.height=N;
  painted.getContext('2d').putImageData(new ImageData(b,N,N),0,0);
  biomes.image=painted;biomes.needsUpdate=true;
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
  const heightMap=new T.DataTexture(Float32Array.from(h,n=>n/128-64),N,N,T.RedFormat,T.FloatType);
  heightMap.magFilter=heightMap.minFilter=T.NearestFilter;heightMap.needsUpdate=true;
  const trailAt=(x,z)=>{
    const k=4*((x*.8+1024.5|0)+N*(z*.8+1024.5|0));
    return m[k+3]?1:m[k+2]/255;
  };
  return {h,biomes,cover,trees,surfaceAt,heightAt,heightMap,trailAt};
}
// The coastline is independent of distance. Mixed cells keep the same
// full-resolution triangles used to sample the depth of the water. Completely
// submerged cells never reach the rasterizer. Split the boundary of each
// coarse cell to meet fine neighbours, including along every tile edge.
const pitch=C+1;
const fullIndex=(()=>{
  const buf=new Uint16Array(C*C*6);
  for(let z=0,i=0;z<C;z++)for(let x=0;x<C;x++){
    const a=z*pitch+x;
    buf[i++]=a;buf[i++]=a+pitch;buf[i++]=a+1;
    buf[i++]=a+1;buf[i++]=a+pitch;buf[i++]=a+pitch+1;
  }
  return new T.BufferAttribute(buf,1);
})();
const scratch=new Uint16Array(C*C*6);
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
export function terrainMaps(){
  const layers=['leafy_grass','seaside_rock','rock_ground','aerial_grass_rock','coast_sand_rocks_02'];
  return Promise.all(layers.flatMap(id=>['diff','nor_gl'].map(type=>texture(id+'_'+type+'.jpg'))));
}
export function terrain(scene,data,maps){
  const uniforms={biomeAtlas:{value:data.biomes},coverAtlas:{value:data.cover}};
  maps.forEach((m,i)=>uniforms['tile'+i]={value:m});
  const mat=new T.MeshLambertMaterial();
  mat.shadowSide=T.FrontSide;
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='attribute float bank; varying float damp; centroid varying vec3 geoP;varying vec3 geoN;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n geoP=position;geoN=normal;damp=bank;');
    shader.fragmentShader=Object.keys(uniforms).map(u=>'uniform sampler2D '+u+';').join('\n')+geoLib+shader.fragmentShader.replace('#include <map_fragment>',geoMix).replace('#include <normal_fragment_maps>','normal = normalize(mat3(viewMatrix)*worldN);');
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
  function update(camera,quality){
    const pos=camera.position;
    for(let k=0;k<tiles.length;k++){
      let t=tiles[k],d=Math.hypot(pos.x-t.cx,pos.z-t.cz,Math.max(0,pos.y-300)*.32)/(quality===0?.77:quality===2?1.3:1);
      t.mesh.geometry.setIndex(t.indices[d<255?0:d<518?1:d<1050?2:3]);
    }
  }
  return {update,maps};
}
const geoLib=`
centroid varying vec3 geoP;
varying float damp;
varying vec3 geoN;
vec3 tri(sampler2D t, vec3 p, vec3 w) {
 return texture2D(t,p.zy).rgb*w.x+texture2D(t,p.xz).rgb*w.y+texture2D(t,p.xy).rgb*w.z;
}
vec3 triN(sampler2D t,vec3 p,vec3 w) {
 vec2 a=texture2D(t,p.zy).rg-.5;
 vec2 b=texture2D(t,p.xz).rg-.5;
 vec2 c=texture2D(t,p.xy).rg-.5;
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
 vec2 um=gp*.062+sin(gp.yx*.11)*.038;
 vec3 broad=texture2D(tile6,um).rgb;
 vec3 fine=texture2D(tile0,gp*.37).rgb;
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
 vec3 gravel=texture2D(tile4,gp*.24).rgb;
 vec3 coast=texture2D(tile8,gp*.059).rgb;
 vec3 cliff=tri(tile2,geoP*.081,weight)*1.04;
 vec3 uplift=vec3(geoP.x,geoP.y+geoP.x*.32+sin(geoP.z*.037)*5.,geoP.z);
 vec3 strata=tri(tile8,uplift*vec3(.014,.031,.014),weight);
 float sediment=tri(tile2,geoP*.008,weight).g;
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
 vec2 bn=texture2D(tile1,gp*.37).xy-.5;
 vec2 pn=texture2D(tile5,gp*.24).xy-.5;
 vec2 rn=texture2D(tile7,um).xy-.5;
 vec2 nn=mix(bn*.52+rn*.6,pn*(.85-.29*rut),max(sand,path));
 vec3 detail=mix(vec3(nn.x,0.,-nn.y),triN(tile3,geoP*.081,weight)*1.65+triN(tile9,uplift*vec3(.014,.031,.014),weight)+triN(tile3,geoP*.008,weight)*.88,stone*(1.-path));
 // Fine grit and leaf litter use different texel scales from the broad
 // strata. Fade only their high frequencies, so they cannot swim at range.
 float closeDetail=1.-smoothstep(4.,42.,vdist);
 if(closeDetail>0.){
   vec2 local=mat2(.8,.6,-.6,.8)*gp*1.43;
   vec3 grit=texture2D(tile4,local).rgb;
   vec2 gritN=texture2D(tile5,local).xy-.5;
   vec3 grassDetail=texture2D(tile0,local*.69).rgb;
   vec2 blades=texture2D(tile1,local*.69).xy-.5;
   float groundCover=max(path,sand);
   vec2 slope=mat2(.8,-.6,.6,.8)*mix(blades*.36,gritN*.51,groundCover)*vec2(1.,-1.);
   vec3 stoneDetail=tri(tile2,geoP*.83,weight);
   vec3 fineNormal=mix(vec3(slope.x,0.,slope.y),triN(tile3,geoP*.83,weight)*1.13,stone);
   float relief=mix(mix(grassDetail.g-.51,grit.g-.415,groundCover),stoneDetail.g-.255,stone);
   albedo*=clamp(1.+closeDetail*.67*relief,.73,1.35);
   detail+=fineNormal*closeDetail;
 }
 vec3 worldN=normalize(N+detail);
 float shade=clamp(bi.b,.16,1.);
 diffuseColor.rgb=pow(max(albedo,vec3(.01)),vec3(2.17))*shade;
`;
