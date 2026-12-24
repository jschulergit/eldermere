// Sixteen matching trees. Close wood and folded leaves sit inside the
// regular model range, followed by simpler branches and four baked views.
// World convention: metres, Y up. All tree anchors are terrain coordinates.
import * as THREE from 'three';
import {lightField} from './lamps.js';
import {loadTexture} from './textures.js';
import {barkAndLeafNormals,barkLibrary} from './bark.js';
import {windGLSL,lightGLSL,foliageUniforms} from './foliage.js';

const MODEL_COUNT = 16;
const base = new URL('./assets/arbor/', import.meta.url);
const asset = path => new URL(path, base).href;

function readTrees(bytes) {
  let cursor = 0;
  const data = new DataView(bytes);
  const word = () => { const v = data.getUint32(cursor, true); cursor += 4; return v; };
  if (word() !== MODEL_COUNT) throw new Error('Mismatched woodland geometry.');
  return Array.from({ length: MODEL_COUNT }, () => {
    // Both LODs share a vertex buffer; the simpler index skips stems,
    // exposed roots and the central bend of each curved branch.
    const vertices = word(), full = word(), reduced = word();
    const array = new Float32Array(bytes, cursor, vertices * 12);
    cursor += array.byteLength;
    const buffer = new THREE.InterleavedBuffer(array, 12);
    return [full, reduced].map(count => {
      const g = new THREE.BufferGeometry();
      for (const [name, size, offset] of [
        ['position',3,0], ['normal',3,3], ['uv',2,6], ['color',3,8], ['flex',1,11]
      ]) g.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, size, offset));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes, cursor, count), 1));
      cursor += count * 2;
      return g;
    });
  });
}

// Combine the two close meshes before upload so adding individual leaves
// and their supporting twigs costs no extra draw call per species.
function combineTree(wood,leaves,collars){
  const a=wood.attributes.position.data.array,b=leaves.attributes.position.data.array;
  const data=new Float32Array(a.length+b.length);
  data.set(a);data.set(b,a.length);
  const joined=new THREE.InterleavedBuffer(data,12);
  const geo=new THREE.BufferGeometry();
  for(const [name,att] of Object.entries(wood.attributes))
    geo.setAttribute(name,new THREE.InterleavedBufferAttribute(joined,att.itemSize,att.offset));
  const ia=wood.index.array,ib=leaves.index.array;
  const offset=a.length/12;
  const combined=new Uint16Array(ia.length+ib.length);
  if(collars){
    const joins=new Float32Array(data.length/3);
    joins.set(collars);
    geo.setAttribute('arbJoin',new THREE.BufferAttribute(joins,4));
  }
  if(data.length/12>65535)throw Error('Tree index overflow');
  combined.set(ia);
  for(let i=0;i<ib.length;i++)combined[ia.length+i]=ib[i]+offset;
  geo.setIndex(new THREE.BufferAttribute(combined,1));
  return geo;
}

// Seed a tileable void-and-cluster rank texture once. A blue-noise ordering
// avoids regular bands of diagonal dots where tree silhouettes disagree.
function transitionMask() {
  const n=32, count=n*n, initial=count/8;
  const touched=new Uint8Array(count), ranks=new Uint8Array(count);
  const density=new Float64Array(count), kernel=[];
  for(let y=-6;y<=6;y++) for(let x=-6;x<=6;x++){
    kernel.push([x,y,Math.exp(-(x*x+y*y)/4.5)]);
  }
  function shift(index,sign){
    const u=index%n, v=Math.floor(index/n);
    touched[index]=sign>0?1:0;
    for(const [x,y,w] of kernel) density[((u+x)&31)+((v+y)&31)*n]+=w*sign;
  }
  function peak(occupied){
    const sign=occupied?1:-1;
    let index=-1, score=-Infinity;
    for(let i=0;i<count;i++){
      if(touched[i]!==occupied)continue;
      const d=density[i]*sign;
      if(d>score){index=i;score=d;}
    }
    return index;
  }
  let seed=39185;
  while(touched.reduce((a,b)=>a+b,0)<initial){
    seed=Math.imul(seed,1664525)+1013904223>>>0;
    const i=seed>>>22;
    if(!touched[i])shift(i,1);
  }
  for(let i=0;i<initial*2;i++){
    const cluster=peak(1);
    shift(cluster,-1);
    const hole=peak(0);
    shift(hole,1);
    if(cluster===hole)break;
  }
  const start=touched.slice(), energy=density.slice();
  for(let rank=initial-1;rank>=0;rank--){
    const i=peak(1);
    ranks[i]=rank>>2;
    shift(i,-1);
  }
  touched.set(start); density.set(energy);
  for(let rank=initial;rank<count;rank++){
    const i=peak(0);
    ranks[i]=rank>>2;
    shift(i,1);
  }
  const texture=new THREE.DataTexture(ranks,n,n,THREE.RedFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.needsUpdate=true;
  return texture;
}

// The different representations partition a single [0,1) noise interval. The
// same uniforms and intervals run in the main, reflection and shadow passes.
// Smoothstep widths are fractions of each individual tree's switch distance.
const beginFade = `
  uniform vec3 arbObserver;
  uniform float arbReach;
  uniform float arbTrail;
  varying vec4 vArborCut;
  float arbFade(float distanceToEye, float radius) {
    return smoothstep(.82,1.18,distanceToEye/radius);
  }
  float arbSeed(vec3 root) {
    return floor(1024.*fract(dot(root.xz,vec2(.39407,.121739))));
  }
`;
const rankMask = `
  varying vec4 vArborCut;
  uniform sampler2D arbMask;
  float arbRank(vec2 pixel) {
    float seed=floor(vArborCut.z+.5);
    vec2 maskUV=(pixel+vec2(mod(seed,32.),floor(seed/32.)))/32.;
    return (texture2D(arbMask,maskUV).r*255.+.5)/256.;
  }
`;
const fadeTest = `
  #include <alphatest_fragment>
  if(vArborCut.w>0.)discard;
  if (vArborCut.x>.00001 || vArborCut.y<.99999) {
    float threshold=arbRank(gl_FragCoord.xy);
    if (threshold<vArborCut.x || threshold>=vArborCut.y) discard;
  }
`;
const branchFade = `
  vec3 root = instanceMatrix[3].xyz;
  // In the path inspector retain trunks as obstacle markers, cutting away
  // the local canopy so the observer can see the ground under the trees.
  vArborCut.w=arbTrail>0.&&distance(root.xz,arbObserver.xz)<37.?position.y*instanceMatrix[1].y-1.75:-1.;
  vec3 center = root + vec3(0.,.5 * instanceMatrix[1].y,0.);
  float d = distance(arbObserver,center) / arbReach;
  float twigFade = arbFade(d,arbBand.x);
  #if defined(ARBOR_CLOSE) || defined(ARBOR_NEAR)
    // A capsule around the tree avoids dropping detail at the foot of a
    // particularly tall pine, where its centre might be many metres away.
    vec3 dc=abs(arbObserver-center);
    float height=instanceMatrix[1].y;
    dc.y=max(0.,dc.y-height*.5);
    float tight=min(arbBand.x*.54,clamp(height*1.47,12.,26.));
    float stemFade=arbFade(length(dc)/arbReach,tight);
  #endif
  #ifdef ARBOR_NEAR
    vArborCut.xyz = vec3(twigFade,flex<0.?stemFade:1.,arbSeed(root));
  #elif defined(ARBOR_CLOSE)
    vArborCut.xyz = vec3(stemFade,1.,arbSeed(root));
  #else
    vArborCut.xyz = vec3(arbFade(d,arbBand.y),twigFade,arbSeed(root));
  #endif
  #ifdef ARBOR_LIT
    #ifdef ARBOR_CLOSE
      vJoin=vec3(0.);
    #endif
    if(flex<0.){
      // Wood stores AO, ring perimeter and local radius in the colour
      // attribute. Wrap exactly an integer number of scans per ring.
      float circumference=max(.0001,color.g);
      float width=length(instanceMatrix[0].xyz)*circumference;
      float turns=max(1.,floor(width/barkSize.x+.5));
      vec2 offset=fract(vec2(.417,.737)*arbSeed(root));
      float vScale=mix(.34,1.,smoothstep(.12,barkSize.x,width));
      vMapUv=vec2(uv.x*turns/circumference,uv.y*instanceMatrix[1].y/(barkSize.y*vScale))+offset;
      vArborFlutter.y=color.b*length(instanceMatrix[0].xyz);
      vColor=vec3(color.r*(.89+.22*offset.x));
      #ifdef ARBOR_CLOSE
        float period=max(arbJoin.z,.0001);
        float parentWidth=period*length(instanceMatrix[0].xyz);
        float repeats=max(1.,floor(parentWidth/barkSize.x+.5));
        float vertical=mix(.34,1.,smoothstep(.12,barkSize.x,parentWidth));
        vec2 projected=vec2(arbJoin.x*repeats/period,arbJoin.y*instanceMatrix[1].y/(barkSize.y*vertical))+offset;
        vJoin=vec3(arbJoin.w<0.?arbJoin.xy:projected,arbJoin.w);
      #endif
    }
  #endif
  #ifdef ARBOR_LIT
    vArborTangent = vec4(mat3(modelViewMatrix)*mat3(instanceMatrix)*arbTangent.xyz, arbTangent.w);
  #endif
  // Don't rasterize fully faded geometry retained in the CPU safety margin.
  if (vArborCut.x>=vArborCut.y) transformed=vec3(0.);
`;

const branchMotion = `
  #include <begin_vertex>
  vec3 base = instanceMatrix[3].xyz;
  vec3 p = (instanceMatrix * vec4(position,1.)).xyz;
  #ifdef ARBOR_LIT
    vArborRest=p;
  #endif
  // Sample one travelling front per bough, with a common centre of effort
  // near the trunk. Shared endpoints move together, including in shadows.
  vec2 wind = elderWind(mix(base,p,.32));
  float ripple = sin(dot(p, vec3(2.9,1.2,4.2)) - arbTime * 4.7);
  float leafFlex=max(flex,0.);
  float flutter = (.27+.78*length(wind))*leafFlex;
  vArborFlutter = vec2(flex<0.?-1.:flutter * (1. - smoothstep(12.,46.,length(p-arbObserver))), ripple);
  float tip = max(position.y,0.);
  vec2 drift = (.017*tip*tip + .006*leafFlex)*wind
             + .0031*flutter*ripple*vec2(.6,-.8);
  // Convert a displacement measured in tree heights to the local axes,
  // independent of each instance's horizontal scale and heading.
  vec2 axis=instanceMatrix[0].xz;
  transformed.xz += vec2(dot(drift,axis),dot(drift,instanceMatrix[2].xz))
                    * (instanceMatrix[1].y/dot(axis,axis));
  transformed.y += .0027*flutter*ripple-.0016*leafFlex*dot(wind,wind);
`;

// At eye level a leaf tip flickers faster than its supporting limb. Keep
// motion within the texture's padded border and freeze it past the near LOD.
const leafDetail = `
  vec2 arbUv = vMapUv;
  if(vArborFlutter.x>=0.){
    #ifndef ARBOR_CLOSE
    if (vArborFlutter.x > .001) {
      vec2 cycle = vec2(118.,176.) * arbUv.yx + vArborFlutter.y;
      arbUv += (.00165 * vArborFlutter.x) * sin(cycle + arbTime * vec2(5.8,-6.9));
    }
    #endif
    diffuseColor*=texture2D(map,arbUv);
    #ifndef ARBOR_CLOSE
      vec2 local=fract(vMapUv*2.);
      float edge=min(local.y,min(local.x,1.-local.x));
      diffuseColor.a*=smoothstep(.012,.061,edge);
    #endif
  }
`;

const transmission = `
  #if NUM_DIR_LIGHTS > 0
    #ifdef ARBOR_LIT
      if(vArborFlutter.x>=0.){
        outgoingLight=elderLeafLight(outgoingLight,diffuseColor.rgb,normal*mat3(viewMatrix),vArborRest,.82,.46);
      }else{
        // Soft light returned by the meadow and the sky inside the crown.
        // This uses the bumped normal, so shaded bark retains its ridges.
        float skyWeight=clamp(.5+.5*dot(normal,viewMatrix[1].xyz),0.,1.);
        float skyKey=dot(normal,directionalLights[0].direction);
        if(elderCinema>.5 && vArborFlutter.y>.026 && distance(vArborRest,cameraPosition)<38.){
          // Damp ridges host moss on the sheltered side. Crustose lichen
          // breaks at deep fissures in the scan and thins in the canopy.
          vec3 worldN=normal*mat3(viewMatrix);
          vec3 b=texture2D(barkColour,vMapUv*1.87+.32).rgb;
          float crest=dot(b,vec3(.68,.95,.53));
          float knots=.64*sin(dot(vArborRest,vec3(3.4,4.8,3.2)))+.36*cos(9.3*vArborRest.y-vArborRest.x);
          float colony=smoothstep(.30,.56,crest+.135*knots);
          float moisture=smoothstep(.018,.23,vArborFlutter.y)*(.69+.31*worldN.z);
          float arbEncrust=colony*moisture*(1.-smoothstep(27.,38.,distance(vArborRest,cameraPosition)));
          vec3 tint=mix(vec3(.76,1.16,.65),vec3(1.13,1.38,1.06),smoothstep(.57,.92,crest+.11*knots));
          outgoingLight=mix(outgoingLight,outgoingLight*tint,arbEncrust);
        }
        vec3 bounce=mix(vec3(.142,.119,.067),vec3(.23,.265,.29),skyWeight);
        outgoingLight+=diffuseColor.rgb*bounce*(.84+.45*skyKey)*mix(vec3(1.),vec3(.061,.089,.166),arbNight);
      }
    #else
      vec3 billboardPoint=cameraPosition-vViewPosition*mat3(viewMatrix);
      outgoingLight=elderLeafLight(outgoingLight,diffuseColor.rgb,normal*mat3(viewMatrix),billboardPoint,.59,0.);
    #endif
  #endif
  #include <opaque_fragment>
`;

// Blend adjacent baked elevations instead of rounding at 12.5 degree
// boundaries. The highest slice is locked to the tree's original world
// rotation, so flying directly overhead cannot spin a treetop.
const farVaryings = `
  varying vec4 vArborAxes;
  varying vec3 vArborNext;
  varying vec2 vArborTile;
`;
const canopyProjection = `
  #include <begin_vertex>
  vec3 root = instanceMatrix[3].xyz;
  vec3 center = root + vec3(0.,.5 * instanceMatrix[1].y,0.);
  float d = distance(arbObserver,center) / arbReach;
  float altitudeFade = arbFade(d,treeInfo.y);
  vArborCut = vec4(0.,altitudeFade,arbSeed(root),arbTrail>0.&&distance(root.xz,arbObserver.xz)<37.?1.:-1.);
  vec3 look = isOrthographic
    ? vec3(viewMatrix[0].z, viewMatrix[1].z, viewMatrix[2].z)
    : normalize(cameraPosition - center);
  vec3 toViewer = dot(look.xz,look.xz)<.00000001
    ? vec3(0.,0.,1.) : normalize(vec3(look.x,0.,look.z));
  vec3 right = vec3(toViewer.z,0.,-toViewer.x);
  float elevation = asin(clamp(look.y,0.,1.));
  float sampleLevel = min(3.,elevation*2.29183118);
  float level = min(2.,floor(sampleLevel));
  float blend = smoothstep(.075,.925,sampleLevel-level);
  vec2 tile = vec2(mod(treeInfo.x,8.),floor(treeInfo.x/8.)*4.+level);
  vec2 corner = vec2(position.x, -position.y);
  float topWeight = smoothstep(1.7,3.,sampleLevel);
  corner.x *= treeInfo.x < 6. ? mix(.54,1.,topWeight) : 1.;
  vMapUv = (tile + .5 + corner) * .125;
  vec2 nextRight = right.xz;
  vec2 nextCorner = corner;
  if (level>1.5) {
    vec2 offsetXZ = right.xz*corner.x + toViewer.xz*corner.y;
    nextRight = vec2(cos(treeInfo.w),-sin(treeInfo.w));
    nextCorner = vec2(dot(offsetXZ,nextRight),dot(offsetXZ,vec2(-nextRight.y,nextRight.x)));
  }
  vArborAxes = vec4(right.xz,nextRight);
  vArborNext = vec3(nextCorner,blend);
  vArborTile = (tile+vec2(.5,1.5))*.125;
  vec3 up = vec3(0.,cos(elevation),0.)-toViewer*sin(elevation);
  transformed = vec3(0.,.5,0.)+1.3*(right*(corner.x*treeInfo.z)
                                 -up*(corner.y*mix(1.,treeInfo.z,topWeight)));
  if (altitudeFade<=0.) transformed=vec3(0.);
  else {
    // Distant crowns follow the same gust as the full model. From above
    // most of the visible surface is the canopy rather than the trunk.
    float tip=mix(clamp(transformed.y,0.,1.),.76,topWeight);
    transformed.xz+=.017*tip*tip*elderWind(mix(root,center,.32));
  }
`;
const canopyColour = `
  vec4 sampleA=texture2D(map,vMapUv);
  vec2 nextUV=vArborTile+clamp(vArborNext.xy,vec2(-.477),vec2(.477))*.125;
  vec4 leafTexel=sampleA;
  float secondWeight=0.;
  if(vArborNext.z>0.) {
    vec4 sampleB=texture2D(map,nextUV);
    sampleB.a*=1.-smoothstep(.463,.486,max(abs(vArborNext.x),abs(vArborNext.y)));
    float coverage=mix(sampleA.a,sampleB.a,vArborNext.z);
    secondWeight=sampleB.a*vArborNext.z/max(coverage,.0001);
    // Where an opaque branch exists in only one elevation, interpolating
    // alpha alone makes the entire branch switch at one angle. Stagger
    // these pixels with a second, decorrelated rank of the same mask.
    float contrast=abs(sampleA.a-sampleB.a);
    if(contrast>.08 && vArborNext.z<1.){
      float blend=smoothstep(0.,.11,min(vArborNext.z,1.-vArborNext.z));
      float rank=arbRank(gl_FragCoord.yx+vec2(13.,7.));
      coverage=clamp(coverage+blend*contrast*(alphaTest-rank),0.,1.);
    }
    leafTexel=vec4(mix(sampleA.rgb,sampleB.rgb,secondWeight),coverage);
  }
  diffuseColor*=leafTexel;
`;
const canopyNormal = `
  vec3 n = texture2D(arborNormalMap,vMapUv).rgb*2.-1.;
  vec2 a=vArborAxes.xy;
  vec3 worldN=vec3(a.x*n.x-a.y*n.z,n.y,a.y*n.x+a.x*n.z);
  if (vArborNext.z>0.) {
    vec3 nextN=texture2D(arborNormalMap,nextUV).rgb*2.-1.;
    vec2 b=vArborAxes.zw;
    vec3 worldB=vec3(b.x*nextN.x-b.y*nextN.z,nextN.y,b.y*nextN.x+b.x*nextN.z);
    worldN=mix(worldN,worldB,secondWeight);
  }
  vec3 normal=normalize(mat3(viewMatrix)*worldN);
  vec3 nonPerturbedNormal=normal;
`;

function treeMaterials(tex,uniforms,level) {
  const distant=level===2,close=level===3;
  const common={ map:tex,side:THREE.DoubleSide,alphaTest:distant?.39:.38 };
  const lit=close?new THREE.MeshStandardMaterial({...common,vertexColors:true,roughness:.81}):
    new THREE.MeshLambertMaterial({ ...common,vertexColors:!distant });
  lit.userData.arbor=uniforms;
  const depth=new THREE.MeshDepthMaterial({ ...common,depthPacking:THREE.RGBADepthPacking });
  for (const material of [lit,depth]) {
    material.customProgramCacheKey = () => 'arbor-v6-'+level;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms,uniforms,foliageUniforms);
      let vertex=windGLSL+beginFade;
      let fragment=rankMask;
      if(material===lit)fragment+=lightGLSL;
      if (distant) {
        vertex+='attribute vec4 treeInfo;\n'+farVaryings;
        fragment+=farVaryings+'uniform sampler2D arborNormalMap;\n';
      } else {
        const shared='uniform float arbTime; varying vec2 vArborFlutter;\n'+
          (close?'#define ARBOR_CLOSE\n':'')+(material===lit?'#define ARBOR_LIT\nvarying vec3 vArborRest;\n':'');
        vertex+=shared+'attribute float flex; attribute vec2 arbBand; uniform vec4 barkSize;\n';
        fragment+=shared+'uniform float arbNight,elderCinema;\n';
        if(close&&material===lit){
          vertex+='attribute vec4 arbJoin; varying vec3 vJoin;\n';
          fragment+='varying vec3 vJoin;\n';
        }
        if(level===0) vertex+='#define ARBOR_NEAR\n';
        if(material===lit) {
          vertex+='attribute vec4 arbTangent; varying vec4 vArborTangent;\n';
          if(level===1)fragment+='#define ARBOR_SIMPLIFIED\n';
          fragment+='varying vec4 vArborTangent; uniform sampler2D arbRelief,arbPores;\n'+barkLibrary;
        }
      }
      shader.vertexShader=vertex+shader.vertexShader.replace(
        '#include <begin_vertex>',distant?canopyProjection:branchMotion+branchFade);
      shader.fragmentShader=fragment+shader.fragmentShader
        .replace('#include <map_fragment>',distant?canopyColour:leafDetail)
        .replace('#include <alphatest_fragment>',fadeTest);
      if(material===depth)return;
      const shading=distant?canopyNormal:barkAndLeafNormals;
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',transmission)
        .replace('#include <normal_fragment_begin>',shading);
    };
  }
  lightField(lit);
  return {lit,depth};
}

function batch(scene, geo, mats, size, label) {
  const mesh = new THREE.InstancedMesh(geo, mats.lit, Math.max(1,size));
  mesh.name = label;
  mesh.customDepthMaterial = mats.depth;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.setColorAt(0, new THREE.Color(1,1,1));
  mesh.count = 0;
  scene.add(mesh);
  return mesh;
}

const fract = n => n - Math.floor(n);

const largestReach=1.32, pad=4.25, step=.02;
const tileWidth=128, tile=x=>Math.floor(x/tileWidth);
// Keep the midpoint of the cylinder for LOD, but measure bark detail from
// the cylinder itself. The same dimensions appear in branchFade above.
function stemRange(p){
  return Math.min(p.near*.54,Math.max(12,Math.min(26,p.matrix.elements[5]*1.47)));
}

// Size every instance buffer for the densest possible camera tile at Ultra,
// rather than reserving three matrix and colour slots for every island tree.
// Bins are also used at runtime so moving the eye only visits local stands.
function spatialIndex(plants,n){
  const capacities=new Uint32Array(3*n),bins=new Map(),counts=new Map();
  const key=(x,z)=>x+65536*z;
  for(const p of plants){
    const i=tile(p.x),j=tile(p.z),id=key(i,j);
    let block=bins.get(id);
    if(!block){
      block={x:(i+.5)*tileWidth,z:(j+.5)*tileWidth,range:0,trees:[]};
      bins.set(id,block);
    }
    // The hand-placed grove retains a lightweight 3D silhouette all the
    // way to the horizon. A zero upper bound marks those exceptions.
    block.range=Math.max(block.range,p.mid||Infinity);
    block.trees.push(p);
    const slot=3*p.variation;
    if(!p.mid)capacities[slot+1]++;
    const end=(p.mid||p.near)*largestReach*1.18+pad;
    const near=p.near*largestReach*1.18+pad;
    const tight=stemRange(p)*largestReach*1.18+pad;
    for(let z=tile(p.z-end);z<=tile(p.z+end);z++){
      const dz=Math.max(0,Math.abs((z+.5)*tileWidth-p.z)-.5*tileWidth);
      for(let x=tile(p.x-end);x<=tile(p.x+end);x++){
        const dx=Math.max(0,Math.abs((x+.5)*tileWidth-p.x)-.5*tileWidth);
        const d2=dx*dx+dz*dz;
        if(d2>end*end)continue;
        const k=key(x,z);
        let sums=counts.get(k);
        if(!sums){sums=new Uint32Array(3*n);counts.set(k,sums);}
        if(p.mid)capacities[slot+1]=Math.max(capacities[slot+1],++sums[slot+1]);
        if(d2<=near*near)capacities[slot]=Math.max(capacities[slot],++sums[slot]);
        if(d2<=tight*tight)capacities[slot+2]=Math.max(capacities[slot+2],++sums[slot+2]);
      }
    }
  }
  return {capacities,blocks:[...bins.values()]};
}

export function treeInstances(scene,species,plants){
  const {capacities,blocks}=spatialIndex(plants,species.length);
  const stands=species.map(({name,shapes,materials},k)=>shapes.map((g,level)=>{
    const size=Math.max(1,capacities[3*k+level]);
    const bands=new THREE.InstancedBufferAttribute(new Float32Array(2*size),2);
    bands.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('arbBand',bands);
    const m=batch(scene,g,materials[level],size,name+' / '+level);
    m.userData.arborLevel=level;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled=true;
    m.visible=false;
    return m;
  }));
  const batches=stands.flat(),pivot=new THREE.Vector3(1e6,1e6,1e6);
  const append=(m,p)=>{
    const i=m.count++;
    m.setMatrixAt(i,p.matrix);
    m.setColorAt(i,p.color);
    m.geometry.attributes.arbBand.setXY(i,p.near,p.mid||1e6);
  };
  let lastScale=0;
  return (camera,scale)=>{
    if(Math.abs(lastScale-scale)<step && camera.position.distanceToSquared(pivot)<16)return;
    lastScale=scale;
    pivot.copy(camera.position);
    // Cover all possible interpolated reach and position changes before
    // the next upload. The GPU always tests the actual eye position.
    const hi=Math.min(largestReach,scale+step)*1.18,lo=(scale-step)*.82;
    for(const m of batches)m.count=0;
    for(const block of blocks){
      const limit=block.range*hi+pad+tileWidth*Math.SQRT1_2;
      const dx=block.x-pivot.x,dz=block.z-pivot.z;
      if(dx*dx+dz*dz>limit*limit)continue;
      for(const p of block.trees){
        const x=p.x-pivot.x,y=p.y-pivot.y,z=p.z-pivot.z;
        const d2=x*x+y*y+z*z;
        const beyond=p.mid*hi+pad;
        if(p.mid && d2>beyond*beyond)continue;
        const nearEnd=p.near*hi+pad;
        const mediumStart=Math.max(0,p.near*lo-pad);
        const stack=stands[p.variation];
        if(d2<nearEnd*nearEnd){
          append(stack[0],p);
          const end=stemRange(p)*hi+pad;
          const dy=Math.max(0,Math.abs(y)-p.matrix.elements[5]*.5);
          if(x*x+dy*dy+z*z<end*end)append(stack[2],p);
        }
        if(d2>mediumStart*mediumStart)append(stack[1],p);
      }
    }
    for(const m of batches){
      m.visible=m.count>0;
      if(!m.visible)continue;
      // Rebuild the conservative sphere on compacted batches for independent
      // culling by the main, reflection and directional shadow cameras.
      m.computeBoundingSphere();
      m.boundingSphere.radius+=1.5;
      for(const attr of [m.instanceMatrix,m.instanceColor,m.geometry.attributes.arbBand]){
        attr.clearUpdateRanges();
        attr.addUpdateRange(0,m.count*attr.itemSize);
        attr.needsUpdate=true;
      }
    }
  };
}

export function createForest(scene, trees, nativeTerrain=false) {
  const atlas=(name,srgb=false,anisotropy=1)=>loadTexture('arbor/'+name+'.webp',
    {tiled:name==='branch-detail',srgb,anisotropy});
  const uniforms = {
    arbTime: { value: 0 },
    arbNight: { value: 0 },
    arbMask: { value: transitionMask() },
    arbReach: { value: 1 },
    arbRelief: { value: null },
    arbPores: { value: null },
    arbObserver: { value: new THREE.Vector3(1e6,1e6,1e6) },
    arbTrail: { value: 0 },
    arborNormalMap: { value: null }
  };
  let refresh,oakBark;
  let lastCamera;
  const geometry=async name=>{
    const r=await fetch(asset(name+'.bin'));
    if(!r.ok)throw Error('Unable to load '+name);
    return readTrees(await r.arrayBuffer());
  };
  async function scan(name,width,height,mid,depth,tint,gain){
    const [albedo,normal,surface]=await Promise.all(['-colour.webp','-normal.jpg','-surface.jpg']
      .map((suffix,i)=>loadTexture('arbor/'+name+suffix,{flipY:true,srgb:i===0,anisotropy:8})));
    return {
      barkColour:{value:albedo},barkNormal:{value:normal},barkSurface:{value:surface},
      barkSize:{value:new THREE.Vector4(width,height,mid,depth)},barkTint:{value:new THREE.Vector3(...tint)},
      barkGain:{value:gain}
    };
  }
  const ready = Promise.all([
    geometry('woodland'),geometry('heartwood'),geometry('sprigs'),
    nativeTerrain?null:fetch(asset('collars.bin')).then(r=>r.arrayBuffer()).then(b=>new Float32Array(b)),
    atlas('canopy',true,4),atlas('far',true),atlas('normals'),
    atlas('branch-normal',false,2),atlas('branch-detail',false,2),
    atlas('sprigs',true,4),atlas('sprigs-normal',false,4),
    Promise.all([scan('pine',1.31,1.42,.65,.065,[1.31,1.29,1.22],1.50),
      scan('oak',.98,1.98,.51,.055,[1.46,1.43,1.49],1.35),
      scan('cherry',1.05,1.13,.47,.043,[1.17,1.19,1.24],1.70)])
  ]).then(([models,wood,twigs,collars,foliage,far,normals,relief,pores,leaf,veins,scans]) => {
    uniforms.arbRelief.value=relief;
    uniforms.arbPores.value=pores;
    uniforms.arborNormalMap.value=normals;
    let cursor=0;
    for(let k=0;k<models.length;k++){
      const end=cursor+4*wood[k][0].attributes.position.count;
      models[k].push(combineTree(wood[k][0],twigs[k][0],collars?.subarray(cursor,end)));
      cursor=end;
    }
    if(collars&&cursor!==collars.length)throw Error('Tree collar data does not match the trunks.');
    oakBark={map:scans[1].barkColour.value,normalMap:scans[1].barkNormal.value};
    const detail=scans.map(scan=>[
      treeMaterials(foliage,{...uniforms,...scan},0),
      treeMaterials(foliage,{...uniforms,...scan},1),
      treeMaterials(leaf,{...uniforms,...scan,arbRelief:{value:veins}},3)
    ]);
    const horizon = treeMaterials(far, uniforms, 2);
    const info = new Float32Array(4 * trees.length);
    const plane = new THREE.PlaneGeometry();
    plane.setAttribute('treeInfo',new THREE.InstancedBufferAttribute(info,4));
    const sprites = batch(scene,plane,horizon,trees.length,'Woodland • horizon');
    sprites.receiveShadow = false;
    const transform = new THREE.Matrix4(), color = new THREE.Color();
    const plants = trees.map(({x,y,z,h,type,seed},i) => {
      const pine = type === 'pine', gold = type === 'gold';
      const t = fract(seed * 31.712);
      const variation = pine ? Math.floor(t*6) :
        gold ? 12+Math.floor(t*4) : 6+Math.floor(t*6);
      const f = fract(seed*193.17), q = fract(seed*47.269);
      const width = .82 + .37 * f;
      const scale = .84 + .32*fract(seed*343.884);
      const near = Math.min(112, h*5.75) * scale;
      const mid = Math.min(267, h*16.7) * scale;
      const tint = .77+.44*fract(seed*12.38);
      if (pine) color.setRGB(.62+.43*q, .90+.16*q, 1.22-.36*q);
      else if (gold) color.setRGB(1.09, .63+.62*q, .77+.35*q);
      else color.setRGB(.72+.53*q, .93+.14*q, 1.05-.29*q);
      color.multiplyScalar(tint);
      transform.makeScale(h,h,h).setPosition(x,y,z);
      sprites.setMatrixAt(i,transform);
      sprites.setColorAt(i,color);
      info.set([variation,mid,width,seed*39.63],i*4);
      transform.makeRotationY(seed*39.63).scale(new THREE.Vector3(h*width,h,h*width));
      transform.setPosition(x,y,z);
      return { x,y:y+.5*h,z, variation, near:Math.fround(near), mid:info[4*i+1],
               matrix:transform.clone(), color:color.clone() };
    });
    sprites.count = trees.length;
    const species=models.map((shapes,k)=>{
      // Native bark computes the tangent frame from screen derivatives.
      if(!nativeTerrain){
        for(const g of [shapes[0],shapes[2]]){
          g.computeTangents();
          g.setAttribute('arbTangent',g.getAttribute('tangent'));
          g.deleteAttribute('tangent');
        }
        // Share the frame between LODs so furrows stay aligned at the crossover.
        shapes[1].setAttribute('arbTangent',shapes[0].getAttribute('arbTangent'));
      }
      return {name:'Woodland • '+k,shapes,materials:detail[k<6?0:k<12?1:2]};
    });
    refresh=treeInstances(scene,species,plants);
    if(lastCamera)refresh(lastCamera,uniforms.arbReach.value);
  });
  return {
    ready,
    get oakBark(){return oakBark;},
    get reach(){return uniforms.arbReach.value;},
    update(camera, timeSeconds, quality = 1, night=0, dt=1/60, inspect=false) {
      uniforms.arbTrail.value=inspect?1:0;
      uniforms.arbNight.value=night;
      uniforms.arbTime.value = timeSeconds;
      uniforms.arbObserver.value.copy(camera.position);
      const target=[.63,1,largestReach][quality];
      const current=uniforms.arbReach.value;
      const reach=!lastCamera||Math.abs(current-target)<.002?target:THREE.MathUtils.damp(current,target,3.5,dt);
      uniforms.arbReach.value=reach;
      lastCamera=camera;
      if(refresh)refresh(camera,reach);
    }
  };
}
