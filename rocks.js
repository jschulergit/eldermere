import * as T from 'three';

const { sin, cos, abs, max, min, sqrt, hypot } = Math;
const tau = Math.PI*2;
const V = T.Vector3;
const sat = x => min(1,max(0,x));
const rand = seed => () => (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;

// Cut an irregular solid along a set of shearing planes. Adjacent vertices
// share a weathered fracture edge. Worn river stones use a softer profile.
function outcrop(id,detail) {
  const rnd=rand(5278+3791*id), worn=id>=6;
  const cuts=[];
  const axis=[new V(1,0,0),new V(0,1,0),new V(0,0,1)];
  const perturb=()=>rnd()*.6-.3;
  for(const dir of axis) for(const sign of [-1,1]) {
    const n=dir.clone().multiplyScalar(sign).add(new V(perturb(),perturb(),perturb()));
    cuts.push(n.normalize().multiplyScalar(.93+rnd()*.39));
  }
  for(let j=0;j<10;j++){
    const a=rnd()*tau;
    cuts.push(new V(cos(a),perturb()*4,sin(a)).normalize().multiplyScalar(.71+rnd()*.43));
  }
  const phase=rnd()*tau;
  function radius(n) {
    let dist=worn?.94:.76;
    for (const p of cuts) {
      const t=p.dot(n), bevel=worn?.24:.062;
      const edge=max(0,bevel-abs(t-dist));
      dist=max(t,dist)+edge*edge/(4*bevel);
    }
    const grain=sin(7*n.y+n.z*3+phase)*cos(n.x*5-n.z*4)
      +.46*sin(n.y*13+n.z*9+phase)*sin(15*n.x+n.y*6);
    const joint=abs(sin(4.2*n.y+1.7*n.x+phase+.18*grain));
    return (1.+(worn?.027:.063)*grain-(worn?.02:.091)*Math.exp(-11*joint))/dist;
  }
  const src=new T.IcosahedronGeometry(1,detail);
  const attr=src.getAttribute('position'), n=new V(), ids=new Map();
  const pos=[],ix=[];
  for(let i=0;i<attr.count;i++) {
    n.fromBufferAttribute(attr,i).normalize();
    const code=[n.x,n.y,n.z].map(v=>Math.round(v*1e4)).join('/');
    if (!ids.has(code)){
      ids.set(code,pos.length/3);
      n.multiplyScalar(radius(n));
      pos.push(n.x,n.y,n.z);
    }
    ix.push(ids.get(code));
  }
  src.dispose();
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

const rockLib=`
  varying vec3 ledgeP,ledgeN;
  varying vec2 ledgeInfo;
  uniform sampler2D rockDiffuse,rockNormal,mossDiffuse,mossNormal,scree;
  vec3 ledgeSample(sampler2D tex, vec3 p, vec3 w) {
    return texture2D(tex,p.zy).rgb*w.x+texture2D(tex,p.xz).rgb*w.y+texture2D(tex,p.xy).rgb*w.z;
  }
  vec3 ledgeSlope(sampler2D tex, vec3 p, vec3 w) {
    vec2 a=texture2D(tex,p.zy).rg-.5;
    vec2 b=texture2D(tex,p.xz).rg-.5;
    vec2 c=texture2D(tex,p.xy).rg-.5;
    return vec3(0.,-a.y,a.x)*w.x+vec3(b.x,0.,-b.y)*w.y+vec3(c.x,-c.y,0.)*w.z;
  }
`;
const surface=`
  vec3 p=ledgeP;
  vec3 faceN=normalize(cross(dFdx(p),dFdy(p)));
  float ridge=ledgeInfo.y;
  vec3 n=normalize(mix(normalize(ledgeN),faceN,.29+.18*ridge));
  vec3 w=pow(abs(n),vec3(5.));
  w/=max(.0001,dot(w,vec3(1.)));
  vec3 uplift=vec3(p.x,p.y+p.x*.32+sin(p.z*.037)*5.,p.z);
  vec3 fineP=p*mix(.234,.081,ridge);
  vec3 broadP=mix(p*.106,uplift*vec3(.014,.031,.014),ridge);
  vec3 baseRock=ledgeSample(rockDiffuse,fineP,w);
  vec3 cover=ledgeSample(mossDiffuse,broadP,w);
  float moss=smoothstep(.43,.78,n.y+.51*(cover.g-.34)+.34*(baseRock.r-.33));
  moss*=.85*(1.-smoothstep(90.,216.,p.y))*smoothstep(.28,1.5,p.y);
  vec3 natural=baseRock*vec3(1.05,1.25,1.48)+.37*cover+.024;
  vec3 mossy=cover*vec3(1.17,1.29,.86)+.19*baseRock;
  vec3 stoneHue=mix(natural,mossy,moss);
  // Tilted mineral seams cut through adjacent rocks with matching bedding.
  float bedding=p.y*.82+p.x*.19-p.z*.12+.14*sin(p.z*.62+p.x*.94)+.52*(cover.g-.36);
  float seam=abs(fract(bedding*.68)-.55);
  float f=1.-smoothstep(.06,.32,fwidth(bedding));
  stoneHue*=1.-.24*(1.-smoothstep(.0,.044,seam))*f;
  stoneHue+=vec3(.073,.068,.055)*(1.-smoothstep(.025,.098,seam))*f;
  float salt=cover.r*.44+baseRock.b*.18-.16;
  float wet=1.-smoothstep(.06,.39,p.y+salt);
  stoneHue*=mix(vec3(1.),vec3(.62,.69,.72),wet);
  float snow=0.;
  if(ridge>0.) {
    float gravel=texture2D(scree,p.xz*.24).g;
    float sediment=ledgeSample(rockDiffuse,p*.008,w).g;
    vec3 localCliff=baseRock*1.04*vec3(1.,1.075,1.15)+.46*cover;
    localCliff=localCliff*(.6+gravel*.37+sediment*1.22)+.028;
    stoneHue=mix(stoneHue,localCliff,ridge);
    snow=smoothstep(190.,236.,p.y+104.*(n.y-.63)+(sediment-.26)*128.);
    stoneHue=mix(stoneHue,vec3(.93,.945,1.)*(.81+.4*gravel),snow);
  }
  float ao=mix(.34+.4*ridge,1.,smoothstep(-.15,.6,ledgeInfo.x));
  vec3 rough=ledgeSlope(rockNormal,fineP,w)*1.42+ledgeSlope(mossNormal,broadP,w)*.83;
  float closeRock=(1.-smoothstep(3.,32.,distance(p,cameraPosition)))*(1.-moss*.48);
  if(closeRock>0.){
    vec3 grainPoint=p*.83;
    float mineral=ledgeSample(rockDiffuse,grainPoint,w).g;
    stoneHue*=clamp(1.+closeRock*.72*(mineral-.255),.81,1.25);
    rough+=closeRock*ledgeSlope(rockNormal,grainPoint,w)*1.1;
  }
  diffuseColor.rgb=pow(max(stoneHue,vec3(.015)),vec3(2.16))*ao;
  vec3 ledgeFinal=normalize(n+rough*(1.-snow*.69));
`;

function stoneMaterial(maps) {
  const mat=new T.MeshStandardMaterial({roughness:.89});
  mat.userData.rockMaps=maps;
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{
      rockDiffuse:{value:maps[2]},rockNormal:{value:maps[3]},
      mossDiffuse:{value:maps[8]},mossNormal:{value:maps[9]},scree:{value:maps[4]}
    });
    s.vertexShader='varying vec3 ledgeP,ledgeN; varying vec2 ledgeInfo;\n'+
      s.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        ledgeP=(instanceMatrix*vec4(position,1.)).xyz;
        ledgeN=transformedNormal*mat3(viewMatrix);
        ledgeInfo=vec2(position.y,smoothstep(55.,76.,instanceMatrix[3].y));
      `);
    s.fragmentShader=rockLib+s.fragmentShader
      .replace('#include <map_fragment>',surface)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\n roughnessFactor=mix(.88,.28,wet);')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*ledgeFinal);');
  };
  return mat;
}

// Store broad contact shadows in the same blue channel as the terrain's
// baked AO. Only the optical depth texture sees submerged stones, leaving
// the actual terrain heights and the flight controller untouched.
function contacts(land) {
  const n=land.biomes.image.width;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(land.biomes.image,0,0);
  const pixels=ctx.getImageData(0,0,n,n), col=pixels.data;
  const bottom=land.heightMap.image.data;
  return {
    add(x,z,y,a,b,h,angle){
      if(a<.38) return;
      const centerX=x*.8+(n-1)*.5, centerZ=z*.8+(n-1)*.5;
      const span=max(a,b)*1.6+1;
      const startX=max(0,Math.floor(centerX-span)),startZ=max(0,Math.floor(centerZ-span));
      const endX=min(n-1,centerX+span),endZ=min(n-1,centerZ+span);
      const c=cos(angle),s=sin(angle),u=1/(.8*a+.22),v=1/(.8*b+.22);
      for(let j=startZ;j<=endZ;j++)for(let i=startX;i<=endX;i++){
        const dx=i-centerX,dz=j-centerZ;
        const dist=((dx*c+dz*s)*u)**2+((dz*c-dx*s)*v)**2;
        if(dist>3.7) continue;
        const k=i+j*n;
        const shade=1-.69*Math.exp(-1.07*dist)*min(1,a);
        const ix=k*4+2;
        col[ix]=Math.min(col[ix],Math.max(42,col[ix]*shade));
        if(bottom[k]<0 && y<h && y+h>-.8) {
          const peak=y+h*sqrt(max(0,1-dist));
          const edge=peak-max(0,dist-.78)*(.37+a*.39);
          bottom[k]=max(bottom[k],min(0,edge));
        }
      }
    },
    commit(){
      ctx.putImageData(pixels,0,0);
      land.biomes.image=canvas;
      land.biomes.needsUpdate=true;
      land.heightMap.needsUpdate=true;
    }
  };
}

function scatter(land) {
  const {heightAt,trailAt}=land;
  const rng=rand(76310), range=(lo,hi)=>lo+(hi-lo)*rng();
  const paints=contacts(land);
  const list=[];
  const center=new V(),rot=new T.Quaternion(),angles=new T.Euler(),scale=new V();
  function blocked(x,z,r){
    if(abs(x+109)<62+r && abs(z-57)<51+r) return true;
    if(abs(x)<53+r && abs(z-53)<8+r) return true;
    if(hypot(x+135,z+105)<49+r || hypot(x-310,z-145)<14+r) return true;
    if(abs((x-213)*.94+(z+53)*.34)<79+r && abs((z+53)*.94-(x-213)*.34)<61+r) return true;
    if(hypot(x-170,z+23)<21+r || hypot(x-109,z-328)<17+r) return true;
    if(!trailAt) return false;
    if(trailAt(x,z)>.046) return true;
    const d=r*1.12;
    if(r>.65 && (trailAt(x-d,z)>.046 || trailAt(x+d,z)>.046 ||
       trailAt(x,z-d)>.046 || trailAt(x,z+d)>.046)) return true;
    return false;
  }
  function place(x,z,r,aspect,angle,tilt,wet,worn) {
    const h=heightAt(x,z);
    if(h< -aspect*r*1.13 || blocked(x,z,r)) return;
    const id=worn?6+Math.floor(rng()*3):Math.floor(rng()*6);
    // High, exposed seams retain just the tip of a narrow slab. Preserve
    // the full eroded profiles below the tree line and along the rivers.
    const ridge=sat((h-55)/21);
    r*=1-.55*ridge;
    const b=r*range(.46,.93)*(1-.36*ridge),ry=aspect*r*(1-.16*ridge);
    const y=h+(wet && h<0 ? range(-.08,.18):range(-.33,.028))*ry;
    if(y+ry<-.2) return;
    center.set(x,y,z);
    rot.setFromEuler(angles.set(tilt,-angle,range(-.28,.28),'YXZ'));
    scale.set(r,ry,b);
    const matrix=new T.Matrix4().compose(center,rot,scale);
    const tint=range(.66,1.32), shade=range(.87,1.13);
    const color=new T.Color(tint*shade,tint,tint*(2.-shade));
    color.lerp(new T.Color(1,1,1),.82*ridge);
    const size=max(r,ry);
    const cut=min(1500,46+160*size)*range(.82,1.16);
    // Keep the floating dock, the timber approach and moorings clear.
    if(abs(x+31)<22+r && abs(z-89)<2.9+r) return;
    if(abs(x+9)<5+r && abs(z-89)<9+r) return;
    if(hypot(x-13,z-148)<11+r || hypot(x+91,z+380)<12+r) return;
    list.push({x,y,z,r,id,matrix,color,near2:(size*29+6)**2,cut2:cut*cut,small:r<.64});
    paints.add(x,z,y,r,b,ry,angle);
  }
  function slope(x,z,s=2.4) {
    const a=(heightAt(x+s,z)-heightAt(x-s,z))/(2*s);
    const b=(heightAt(x,z+s)-heightAt(x,z-s))/(2*s);
    return [hypot(a,b),Math.atan2(b,a)+Math.PI*.5];
  }
  function cluster(x,z,r,shore,angle,steep) {
    const dir=angle+range(-.47,.47);
    const tilt=shore?range(-.18,.2):range(-.31,.18);
    const tall=shore?range(.44,.95):range(.44,1.02)+sat(steep-.62)*.36;
    const n=shore?range(3,8):range(3,7);
    for(let i=0;i<n;i++) {
      const radius=i===0?r:r*range(.22,.78);
      const u=i===0?0:range(-1.75,1.75)*r;
      const v=i===0?0:range(-.84,.86)*r;
      const px=x+cos(dir)*u+sin(dir)*v,pz=z+sin(dir)*u-cos(dir)*v;
      place(px,pz,radius,tall*range(.7,1.13),dir+range(-.29,.29),
            tilt+range(-.14,.14),shore,shore && rng()<.53);
    }
    // Debris is deposited in a fan below the rock face or along a sand bar.
    const count=shore?range(7,19):range(3,10);
    for(let i=0;i<count;i++){
      const u=range(-2.36,2.36)*r,v=range(-.3,1.35)*r;
      const px=x+cos(dir)*u-sin(dir)*v,pz=z+sin(dir)*u+cos(dir)*v;
      const radius=max(.074,min(r*range(.062,.32),range(.16,1.56)));
      place(px,pz,radius,range(.37,.86),rng()*tau,range(-.27,.28),shore,rng()<.73);
    }
  }
  // Broken bands of tilted stone on exposed slopes. A common strike runs
  // along each contour, with a broad regional variation in concentration.
  for(let z=-1230;z<1230;z+=23)for(let x=-1230;x<1230;x+=23) {
    const u=x+rng()*23,v=z+rng()*23,y=heightAt(u,v);
    if(y<2.8) continue;
    const [steep,angle]=slope(u,v,4);
    const crags=sat((steep-.28)*1.23);
    const patchiness=.57+.25*sin(u*.031+v*.017)+.17*cos(v*.029-u*.01);
    const amount=.056+patchiness*(crags*.92+.14*sat((y-74)/94));
    if(rng()>amount) continue;
    const r=range(1.08,3.4)+crags*range(1.3,4.18)+sat((y-57)*.017)*range(1.1,6.9);
    cluster(u,v,r,false,angle,steep);
  }
  // Follow the actual waterline rather than an assumed river path.
  for(let z=-1230;z<1230;z+=7.5)for(let x=-1230;x<1230;x+=7.5) {
    const u=x+rng()*7.5,v=z+rng()*7.5,y=heightAt(u,v);
    if(y< -2.15||y>2.42) continue;
    const [steep,angle]=slope(u,v);
    const band=.22+.11*cos(u*.05+v*.037)+.07*sin(v*.09-u*.017);
    if(rng()>band+.15*sat(steep-.23)) continue;
    const r=range(.66,2.56)+sat(steep-.26)*range(1.7,4.12)+max(0,-y*.85);
    cluster(u,v,r,true,angle,steep);
  }
  for(const [x,z,r] of [
    [-36,29,2.36],[-33,38,1.3],[-34,69,2.41],[-31,74,1.23],[34,67,2.32],
    [42,79,1.63],[-20,94,2.19],[-16,116,1.7],[49,130,3.1],[43,143,2.4],
    [-21,149,2.76],[-29,165,1.3],[-18,124,3.36],[-43,-52,2.1],[15,-39,2.85],
    [-71,-103,5.5],[-93,-65,4.94],[-157,-55,4.22],[-197,-79,4.25],
    [-80,-89,4.2],[-84,-74,3.47],[-68,-113,3.35]
  ]){
    const [steep,angle]=slope(x,z);
    cluster(x,z,r,heightAt(x,z)<3,angle,steep);
  }
  paints.commit();
  return list;
}

export function createRocks(scene,land,ground) {
  const mat=stoneMaterial(ground.maps);
  const blocks=scatter(land);
  const small=new T.Group(),large=new T.Group();
  small.name='Small stones';large.name='Outcrops';
  scene.add(small,large);
  const capacities=new Uint32Array(18);
  for(const b of blocks) capacities[b.id+(b.small?9:0)]++;
  const batches=Array.from({length:18},(_,k)=>{
    const fine=k>=9;
    const make=detail=>{
      const g=outcrop(k%9,detail);
      const m=new T.InstancedMesh(g,mat,max(1,capacities[k]));
      m.frustumCulled=false;m.receiveShadow=true;m.castShadow=!fine;
      m.setColorAt(0,new T.Color());
      m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.instanceColor.setUsage(T.DynamicDrawUsage);
      m.count=0;
      (fine?small:large).add(m);
      return m;
    };
    return [make(fine?2:5),make(fine?0:1)];
  });
  const all=batches.flat(),previous=new V(1e5,1e5,1e5);
  let lastDetail;
  function update(camera,quality=1) {
    if(previous.distanceToSquared(camera.position)<12 && quality===lastDetail) return;
    previous.copy(camera.position);lastDetail=quality;
    const factor=[.56,1,1.57][+quality]??1;
    for(const m of all)m.count=0;
    for(let i=0;i<blocks.length;i++){
      const b=blocks[i];
      const dx=b.x-previous.x,dy=b.y-previous.y,dz=b.z-previous.z;
      const d2=dx*dx+dy*dy+dz*dz;
      if(d2>b.cut2*factor)continue;
      const m=batches[b.id+(b.small?9:0)][d2>b.near2*factor?1:0];
      m.setMatrixAt(m.count,b.matrix);
      m.setColorAt(m.count,b.color);
      m.count++;
    }
    for(const m of all) {
      m.visible=m.count>0;
      if(m.visible)for(const attr of [m.instanceMatrix,m.instanceColor]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0,m.count*attr.itemSize);
        attr.needsUpdate=true;
      }
    }
  }
  return {update,obstacles:blocks.filter(b=>b.r>=.36)};
}

