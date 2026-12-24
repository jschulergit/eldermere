import * as T from 'three';
import {compressedLayers} from './textures.js';
import {erodedBanks} from './scree.js';

// Generated height tiles cover the complete 2.56 km square. The surveyed
// grid stays authoritative for navigation, architecture and water. A 10 m
// page of additional relief is generated only as the viewer approaches.
const {abs,min,max,hypot,floor,ceil,round,sqrt}=Math;
const clamp=t=>min(1,max(0,t)),smooth=t=>(t=clamp(t),t*t*(3-2*t));
const N=2049,grid=64,span=10,pixels=128,side=pixels+1,layers=88,extent=span/pixels;
const key=(x,z)=>z*1024+x;
const look=(x,z)=>floor(x*.8+1024)+N*floor(z*.8+1024);
const blend=(a,b,t)=>a+(b-a)*t;

function lattice(){
  // The same primitive is submitted for all quadtree leaves, including the
  // shadow pass. Adjacent levels collapse their odd edge vertices onto the
  // coarser grid. No skirts, overlapping geometry or depth bias.
  const points=[],faces=[];
  for(let z=0;z<=grid;z++)for(let x=0;x<=grid;x++){
    const i=points.length/3;
    points.push(x,0,z);
    if(x<grid&&z<grid)faces.push(i,i+grid+1,i+1,i+1,i+grid+1,i+grid+2);
  }
  const p=new T.Float32BufferAttribute(points,3),f=new T.Uint16BufferAttribute(faces,1);
  const n=new Float32Array(points.length);
  for(let i=1;i<n.length;i+=3)n[i]=1;
  const normal=new T.BufferAttribute(n,3);
  return (mat,depth,scene)=>{
    const geom=new T.InstancedBufferGeometry();
    geom.setAttribute('position',p);geom.setAttribute('normal',normal);geom.setIndex(f);
    const ranks=new T.InstancedBufferAttribute(new Float32Array(3*16),3);
    ranks.setUsage(T.DynamicDrawUsage);
    const leaves=new T.InstancedBufferAttribute(new Float32Array(3*16),3);
    leaves.setUsage(T.DynamicDrawUsage);
    geom.setAttribute('edges',ranks);geom.setAttribute('patchCell',leaves);
    const page=new T.InstancedBufferAttribute(new Float32Array(3*16),3);
    page.setUsage(T.DynamicDrawUsage);geom.setAttribute('virtualPage',page);
    geom.boundingSphere=new T.Sphere();
    const mesh=new T.Mesh(geom,mat);
    mesh.name='Quadtree relief';
    mesh.castShadow=mesh.receiveShadow=true;mesh.customDepthMaterial=depth;
    scene.add(mesh);
    return mesh;
  };
}

function field(data,surface){
  const h=data.h,wet=data.pondMask,c=data.cover.image.data;
  // A point lookup in this texture costs one fetch for 16-bit elevation,
  // pond distance and displacement budget. Keep unmodified sides around
  // each shore triangle and authored placements, including town courts.
  const packed=new Uint8Array(h.length*4),slope=new Uint8Array(h.length*4);
  const damp=new Uint8Array(h.length);
  for(let i=0;i<h.length;i++){
    if(h[i]<=8220||wet[i]>136||c[i*4+3]===2){
      for(let j=i-N;j<=i+N;j+=N)damp[j-1]=damp[j]=damp[j+1]=1;
    }
  }
  for(let i=0;i<h.length;i++){
    const k=i*4,y=h[i];
    const dx=((h[i-1]??y)-(h[i+1]??y))/320,dz=((h[i-N]??y)-(h[i+N]??y))/320;
    const inv=127/sqrt(dx*dx+1+dz*dz);
    const grass=c[k]/255;
    packed[k]=y>>8;packed[k+1]=y&255;packed[k+2]=wet[i];
    packed[k+3]=damp[i]?0:c[k+3]>1?30:round(255*min(1,.29+.7*grass+.25*min(1,abs(dx)+abs(dz))));
    slope[k]=128+dx*inv;slope[k+1]=128+inv;slope[k+2]=128+dz*inv;
    slope[k+3]=round(255*max(c[k+2]/255,c[k+3]>40?1:0));
  }
  const heights=new T.DataTexture(packed,N,N),normals=new T.DataTexture(slope,N,N);
  normals.minFilter=normals.magFilter=T.LinearFilter;
  heights.needsUpdate=normals.needsUpdate=true;

  // Filtered versions of the original scan displacement channels. The
  // shader uses the full 4K surface atlas for details smaller than a vertex.
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(surface.userData.heightImage||surface.image,0,0,1024,1024);
  const atlas=ctx.getImageData(0,0,1024,1024).data;
  canvas.width=canvas.height=1;
  const scan=(x,z,offset)=>atlas[offset+((floor(x*512)&511)+(floor(z*512)&511)*1024)*4+2]/255;
  const grass=(x,z)=>scan(.37*x,.37*z,0)-.37;
  const gravel=(x,z)=>scan(.24*x,.24*z,2048)-.36;
  const ledge=(x,z)=>scan(.081*x,.081*z,2097152)-.635;
  const sand=(x,z)=>scan(.059*x,.059*z,2099200)-.628;
  const repeat=512,unit=128;
  const wave=new Uint8Array(repeat*repeat);
  for(let j=0;j<repeat;j++)for(let i=0;i<repeat;i++){
    const x=i/repeat,z=j/repeat;
    const ridge=abs(scan(11*x-3*z,11*z+3*x,2097152)-.63);
    const drench=scan(4*x+z,4*z-x,2097152)-.65;
    const r=-.53*max(0,.043-ridge)+drench*.078+.065*(scan(23*x,23*z,2048)-.36);
    wave[i+repeat*j]=max(0,min(255,round(142+r*1550)));
  }
  const ripples=new T.DataTexture(wave,repeat,repeat,T.RedFormat);
  ripples.magFilter=ripples.minFilter=T.LinearFilter;
  ripples.wrapS=ripples.wrapT=T.RepeatWrapping;ripples.needsUpdate=true;
  const fine=new Uint8Array(side*side*layers*4),store=new T.DataArrayTexture(fine,side,side,layers);
  store.minFilter=store.magFilter=T.LinearFilter;
  store.needsUpdate=true;
  const pool=Array.from({length:layers},(_,layer)=>({layer,frame:-1}));
  const pages=new Map();
  let frame=0,cursor=0;
  const lodEye=new T.Vector3();
  const pad=side+2,cache=new Float32Array(pad*pad);
  function make(layer,ox,oz){
    // The one-vertex apron yields identical derivatives on both sides of a
    // tile and eliminates seams when individual virtual pages are evicted.
    for(let j=0;j<pad;j++)for(let i=0;i<pad;i++){
      const X=ox+(i-1)*extent,Z=oz+(j-1)*extent;
      const u=X*.8+1024,v=Z*.8+1024,x=floor(u),z=floor(v),k=x+z*N;
      const a=u-x,b=v-z;
      const at=k=>slope[4*k+3];
      const path=blend(blend(at(k),at(k+1),a),blend(at(k+N),at(k+N+1),a),b)/255;
      const incline=clamp((255-slope[k*4+1])*.032);
      const coast=clamp((8590-h[k])/350);
      const dry=grass(X,Z)*.079+.029*gravel(X,Z);
      const strata=.32*ledge(X,Z)+.074*gravel(X,Z);
      const detail=blend(blend(dry,strata,incline),.205*sand(X,Z)+.036*gravel(X,Z),coast);
      // Twin depressed ruts follow the same surveyed lane as the colour pass.
      const rut=1-smooth(abs(path-.786)*9);
      cache[i+j*pad]=blend(detail,.14*gravel(X,Z),path)-rut*.033;
    }
    const begin=layer*side*side*4;
    for(let j=0;j<side;j++)for(let i=0;i<side;i++){
      const k=i+1+(j+1)*pad,offset=begin+4*(i+j*side);
      const h=cache[k],l=cache[k-1],r=cache[k+1],a=cache[k-pad],b=cache[k+pad];
      fine[offset]=round(255*clamp(.5+3.4*h));
      fine[offset+1]=round(255*clamp(.5+(l-r)*.25/extent));
      fine[offset+2]=round(255*clamp(.5+(a-b)*.25/extent));
      fine[offset+3]=round(255*clamp(1-2.3*max(0,l+r+a+b-4*h)));
    }
    store.addLayerUpdate(layer);
  }
  const columns=256;
  function place(p){
    frame++;
    let changed=false;
    const nearby=[];
    const kx=floor(p.x/span),kz=floor(p.z/span);
    for(let j=kz-4;j<=kz+4;j++)for(let i=kx-4;i<=kx+4;i++){
      if(abs(i+.5)>=columns*.5||abs(j+.5)>=columns*.5)continue;
      const x=i*span,z=j*span;
      const dx=max(0,abs(p.x-x-5)-5),dz=max(0,abs(p.z-z-5)-5);
      if(dx*dx+dz*dz>34*34)continue;
      const id=key(i,j),page=pages.get(id);
      if(page)page.frame=frame;
      else nearby.push({x,z,id});
    }
    for(const {x,z,id} of nearby){
      while(pool[cursor].frame===frame)cursor=(cursor+1)%pool.length;
      const r=pool[cursor];
      pages.delete(r.id);
      r.frame=frame;r.id=id;
      make(r.layer,x,z);changed=true;
      pages.set(id,r);
    }
    if(changed)store.needsUpdate=true;
  }
  function fineHeight(x,z){
    const y=data.heightAt(x,z);
    if(y<=0)return y;
    const u=x*.8+1024,v=z*.8+1024,k=look(x,z),a=u-floor(u),b=v-floor(v);
    const A=k=>packed[4*k+3];
    const gain=blend(blend(A(k),A(k+1),a),blend(A(k+N),A(k+N+1),a),b)/255;
    if(gain<=.001)return y;
    const dx=x-lodEye.x,dz=z-lodEye.z,d=sqrt(dx*dx+dz*dz);
    if(d>=430)return y;
    const wx=x*repeat/unit,wz=z*repeat/unit,ix=floor(wx),iz=floor(wz);
    const samp=(i,j)=>wave[(i&511)+(j&511)*repeat];
    const w=blend(blend(samp(ix,iz),samp(ix+1,iz),wx-ix),blend(samp(ix,iz+1),samp(ix+1,iz+1),wx-ix),wz-iz);
    let offset=(w-128)/1550;
    if(d<30){
      const ix=floor(x/span),iz=floor(z/span),page=pages.get(key(ix,iz));
      if(page){
        const U=(x-ix*span)/extent,V=(z-iz*span)/extent,I=floor(U),J=floor(V);
        const k=page.layer*side*side+I+side*J;
        const h=blend(blend(fine[k*4],fine[(k+1)*4],U-I),blend(fine[(k+side)*4],fine[(k+side+1)*4],U-I),V-J);
        offset+=(h/255-.5)/3.4*(1-smooth((d-22)/8));
      }
    }
    return y+gain*offset*(1-smooth((d-280)/150));
  }
  return {fineHeight,place,lodEye,pages,uniforms:{landGrid:{value:heights},landGradient:{value:normals},
    landDetail:{value:store},landFlow:{value:ripples},landCamera:{value:lodEye}}};
}

const groundGL=`
attribute vec3 patchCell;
attribute vec3 edges;
attribute vec3 virtualPage;
uniform highp sampler2D landGrid,landGradient,landFlow;
uniform highp sampler2DArray landDetail;
uniform vec3 landCamera;
vec4 terrainSite(vec2 p){
  vec2 q=p*.8+1024.;
  ivec2 i=clamp(ivec2(floor(q)),ivec2(0),ivec2(2047));
  vec2 f=q-vec2(i);
  vec4 a=texelFetch(landGrid,i,0);
  vec4 b=texelFetch(landGrid,i+ivec2(1,0),0);
  vec4 c=texelFetch(landGrid,i+ivec2(0,1),0);
  vec4 d=texelFetch(landGrid,i+ivec2(1,1),0);
  vec4 v=f.x+f.y<1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y);
  float h=dot(v.rg,vec2(256.,1.)*(255./128.))-64.;
  float strength=mix(mix(a.w,b.w,f.x),mix(c.w,d.w,f.x),f.y);
  return vec4(h,v.b,strength,1.);
}
vec3 contactNormal;
float wetLevel;
float cavities;
vec3 terrace(){
  vec2 ij=position.xz;
  float sx=ij.y==0.?edges.x:ij.y==64.?edges.y:1.;
  float sz=ij.x==0.?floor(edges.z/32.):ij.x==64.?mod(edges.z,32.):1.;
  ij-=mod(ij,vec2(sx,sz));
  vec2 p=patchCell.xy+ij*patchCell.z;
  vec4 site=terrainSite(p);
  vec3 n=textureLod(landGradient,(p*.8+1024.5)/2049.,0.).rgb*255.-128.;
  float d=distance(landCamera.xz,p);
  float strength=site.z*(1.-smoothstep(280.,430.,d));
  float dx=textureLod(landFlow,p/128.+.5/512.,0.).r;
  float rise=(dx*255.-128.)/1550.;
  cavities=1.;
  if(virtualPage.z>=0.&&d<30.){
    vec2 local=p-virtualPage.xy;
    vec4 extra=textureLod(landDetail,vec3((local*12.8+.5)/129.,virtualPage.z),0.);
    float gain=1.-smoothstep(22.,30.,d);
    rise+=(extra.r-.5)*gain/3.4;
    n.xz+=(extra.gb-.5)*254.*gain*strength;
    cavities=mix(1.,extra.a,gain*strength);
  }
  wetLevel=site.y;
  contactNormal=normalize(n);
  return vec3(p.x,site.x+rise*strength,p.y);
}
`;
const reliefMix=`
 // The four quadrants correspond to the same ground scans as the base
 // albedo/normal layers. Use unwrapped derivatives past a repeat boundary.
 float coarseMask=1.-smoothstep(64.,138.,vdist);
 float soilAO=1.,soilRough=.89;
 if(coarseMask>0.){
   vec3 grassy=groundScan(gp*.37,vec2(0.),gpDX*.37,gpDY*.37);
   vec3 stones=groundScan(gp*.24,vec2(.5,0.),gpDX*.24,gpDY*.24);
   vec3 rock=sedimentScan(geoP.xz*.081,vec2(0.,.5));
   vec3 bankSand=sedimentScan(gp*.059,vec2(.5));
   vec3 materialScan=mix(mix(mix(grassy,bankSand,sand),rock,stone),stones,path);
   soilAO=mix(1.,(.52+.48*materialScan.r)*poreAO,coarseMask);
   soilRough=mix(.9,clamp(materialScan.g-damp*.39,.18,1.),coarseMask);
   float shelf=clamp(materialScan.b-.44,-.25,.4);
   albedo*=1.+coarseMask*(.33*shelf-.18*path*(1.-materialScan.r));
 }
 diffuseColor.rgb=pow(max(albedo,vec3(.01)),vec3(2.17))*shade*sqrt(soilAO);
`;
const fragmentLib=`
varying float poreAO;
vec3 sedimentScan(vec2 uv,vec2 origin){
  return textureGrad(sedimentAtlas,clamp(fract(uv),.002,.998)*.5+origin,
    dFdx(uv)*.5,dFdy(uv)*.5).rgb;
}
`;
// The terrain scans use the same size and repeat settings. Keep all five
// colour and normal pairs on two units so even the relief pass can bind
// three shadow maps, the lamp volumes and the displacement textures.
function scanLayers(maps){
  const packed=compressedLayers(maps);
  if(packed)return packed;
  const side=maps[0].image.width,canvas=document.createElement('canvas');
  canvas.width=canvas.height=side;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const data=new Uint8Array(5*side*side*4);
  for(let i=0;i<5;i++){
    ctx.drawImage(maps[i].image,0,0,side,side);
    data.set(ctx.getImageData(0,0,side,side).data,i*side*side*4);
  }
  canvas.width=canvas.height=1;
  const t=new T.DataArrayTexture(data,side,side,5);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.needsUpdate=true;
  return t;
}
// Created only on first WebGL compilation. The two terrain materials share
// these arrays across preset changes. WebGPU has its own texture storage.
export function terrainLayers(uniforms,maps){
  if(!uniforms.earthColour){
    uniforms.sedimentAtlas={value:maps.surface};
    uniforms.earthColour={value:scanLayers(maps.filter((_,i)=>i%2===0))};
    uniforms.earthNormal={value:scanLayers(maps.filter((_,i)=>i%2===1))};
  }
  return uniforms;
}
// Both the ordinary tiles and displaced patches must occlude the view
// from below the water, including rays that emerge inside a bank.
export function terrainMaterial(){
  const mat=new T.MeshStandardMaterial({roughness:.89});
  mat.shadowSide=T.FrontSide;
  mat.onBeforeRender=(_renderer,_scene,camera)=>{
    mat.side=camera.userData.waterReflection?T.DoubleSide:T.FrontSide;
  };
  return mat;
}
function material(maps,uniforms,geoLib,geoMix,scans,lamps){
  const mat=terrainMaterial(),depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking});
  depth.side=T.FrontSide;
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,terrainLayers(uniforms,maps),scans.uniforms);
    s.vertexShader=groundGL+'varying float poreAO; centroid varying vec3 geoP;varying vec3 geoN;varying float damp;\n'+s.vertexShader
      .replace('#include <beginnormal_vertex>','vec3 soilPoint=terrace();\n#include <beginnormal_vertex>\nobjectNormal=contactNormal;')
      .replace('#include <begin_vertex>','vec3 transformed=soilPoint;geoP=soilPoint;geoN=contactNormal;damp=wetLevel;poreAO=cavities;');
    const ground=geoMix.replace('diffuseColor.rgb=pow(max(albedo,vec3(.01)),vec3(2.17))*shade;',reliefMix);
    s.fragmentShader=geoLib+fragmentLib+s.fragmentShader
      .replace('#include <map_fragment>',ground)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=clamp(soilRough+surfaceRoughness,.2,.99);')
      .replace('#include <normal_fragment_maps>','normal=normalize(mat3(viewMatrix)*worldN);')
      .replace('#include <aomap_fragment>','reflectedLight.indirectDiffuse*=soilAO;reflectedLight.indirectSpecular*=soilAO;');
  };
  lamps(mat);
  depth.onBeforeCompile=s=>{
    Object.assign(s.uniforms,scans.uniforms);
    s.vertexShader=groundGL+s.vertexShader.replace('#include <begin_vertex>','vec3 transformed=terrace();');
  };
  return {mat,depth};
}

// Closest distance to each patch, rather than its midpoint. The samples
// are dyadic subdivisions of the indivisible 1.25 m shore triangles.
const boundaries=[505,260,89,49,15];
function distance(x,z,size,eye){
  const dx=max(0,abs(x+.5*size-eye.x)-size*.5),dz=max(0,abs(z+.5*size-eye.z)-size*.5);
  return dx*dx+dz*dz+eye.y*eye.y;
}
function levelAt(x,z,eye){
  for(let i=0,s=80;i<5;i++,s*=.5)
    if(distance(floor(x/s)*s,floor(z/s)*s,s,eye)>=boundaries[i]**2)return i;
  return 5;
}
// Displaced cells are batched in small, contiguous Morton-order blocks.
// Tight three-dimensional bounds matter for both mirror and solar cameras.
function visibilityBatches(scene,build,data,shader){
  const meshes=[];
  let used=0;
  const bounds=new Map();
  function emit(x,z,s,l,eye,pages){
    // Split by level as well as spatial key so every batch has 16 or
    // fewer cells even when several octaves meet on one edge.
    const step=s*4;
    const id=key(floor(x/step),floor(z/step))+l*2097152;
    let b=bounds.get(id);
    if(!b){
      let mesh=meshes[used];
      if(!mesh){
        mesh=build(shader.mat,shader.depth,scene);
        meshes.push(mesh);
      }
      used++;
      b={mesh,n:0,x0:x,z0:z,x1:x+s,z1:z+s,low:Infinity,high:-Infinity};
      bounds.set(id,b);
    }
    b.x0=min(b.x0,x);b.z0=min(b.z0,z);b.x1=max(b.x1,x+s);b.z1=max(b.z1,z+s);
    const {h}=data,start=look(x,z);
    for(let j=0;j<=s*.8;j++){
      for(let k=start+j*N;k<=start+j*N+s*.8;k++){
        b.low=min(b.low,h[k]);b.high=max(b.high,h[k]);
      }
    }
    const g=b.mesh.geometry,n=b.n++;
    g.attributes.patchCell.setXYZ(n,x,z,s/grid);
    const near=(x,z)=>1<<max(0,l-levelAt(x,z,eye));
    const a=x+s*.5,c=z+s*.5;
    g.attributes.edges.setXYZ(n,near(a,z-.01),near(a,z+s+.01),near(x-.01,c)*32+near(x+s+.01,c));
    const i=floor(x/span),j=floor(z/span);
    const entry=s<=span?pages.get(key(i,j)):null;
    g.attributes.virtualPage.setXYZ(n,i*span,j*span,entry?.layer??-1);
  }
  function walk(x,z,s,l,eye,pages){
    if(l<5&&distance(x,z,s,eye)<boundaries[l]**2){
      const h=s*.5;
      walk(x,z,h,l+1,eye,pages);walk(x+h,z,h,l+1,eye,pages);
      walk(x,z+h,h,l+1,eye,pages);walk(x+h,z+h,h,l+1,eye,pages);
    }else emit(x,z,s,l,eye,pages);
  }
  function fill(tile,eye,pages){
    for(let i=0;i<2;i++)for(let j=0;j<2;j++)walk(tile.cx-80+80*i,tile.cz-80+80*j,80,0,eye,pages);
  }
  function finish(){
    for(const {mesh,n,x0,z0,x1,z1,low,high} of bounds.values()){
      mesh.visible=high>8192;
      if(!mesh.visible)continue;
      const g=mesh.geometry,{patchCell,edges,virtualPage}=g.attributes;
      const center=g.boundingSphere.center;
      center.set((x0+x1)*.5,(low+high)/256-64,(z0+z1)*.5);
      g.boundingSphere.radius=hypot(x1-x0,z1-z0,(high-low)/128)*.5+.23;
      g.instanceCount=n;
      for(const a of [patchCell,edges,virtualPage]){
        a.clearUpdateRanges();a.addUpdateRange(0,n*3);a.needsUpdate=true;
      }
    }
    for(let i=used;i<meshes.length;i++)meshes[i].visible=false;
    bounds.clear();used=0;
  }
  return {fill,finish};
}
export function adaptiveEarth(scene,data,maps,uniforms,geoLib,geoMix,lamps,bark){
  const build=lattice();
  let scans,batches,small,enabled=false;
  const prev=new T.Vector3(1e6,1e6,1e6);
  data.fineHeight=(x,z)=>enabled?scans.fineHeight(x,z):data.heightAt(x,z);
  return function update(camera,quality,tiles){
    if(quality!==3){
      if(enabled){
        for(const t of tiles)t.mesh.visible=true;
        batches.finish();
        small(camera,false);
        enabled=false;
      }
      return;
    }
    if(!scans){
      scans=field(data,maps.surface);
      data.relief=scans;
      small=erodedBanks(scene,data,maps,bark);
      batches=visibilityBatches(scene,build,data,material(maps,uniforms,geoLib,geoMix,scans,lamps));
    }
    const p=camera.position;
    if(enabled&&prev.distanceToSquared(p)<.25){small(camera,true);return;}
    prev.copy(p);enabled=true;
    const eye=scans.lodEye;
    eye.copy(p);
    eye.y=max(0,p.y-max(0,data.heightAt(p.x,p.z))-7)*.55;
    if(eye.y<48)scans.place(eye);
    if(data.nativeTerrain){small(camera,true);return;}
    for(const t of tiles){
      if(distance(t.cx-80,t.cz-80,160,eye)>505**2){
        t.mesh.visible=true;continue;
      }
      t.mesh.visible=false;
      batches.fill(t,eye,scans.pages);
    }
    batches.finish();
    small(camera,true);
  };
}
