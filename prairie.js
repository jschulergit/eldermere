import * as T from 'three';
import {foliageUniforms,windGLSL,lightGLSL} from './foliage.js';
import {stream,grasses,flowers,sheaf,seedhead,flower} from './pasturePlants.js';
import {traceUniforms,traceGLSL,createTracks} from './swardTracks.js';
import {pollinators} from './nectar.js';
import {meadowDrifts,meadowReach,seedRetention,sightlineGLSL} from './meadowDrifts.js';

const {PI,floor,ceil,min,max,abs,sin,cos,sqrt,hypot}=Math;
const tau=PI*2,tile=8,sat=x=>min(1,max(0,x));
const smooth=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t);};

// Position relative to the undeformed root. Lit and shadow passes use
// identical per-stalk wind, blade curl and animal contact deformation.
const vertexInputs=`
attribute vec4 root;
attribute vec4 phase;
attribute vec4 form;
attribute vec4 rachis;
uniform vec4 animalEye;
uniform vec3 band;
${sightlineGLSL}
`;
const varyings=`
varying vec3 vGrassP;
varying vec4 vGrassLeaf;
`;
const bend=`
  float rangeToRoot=length(root.xyz-elderEye);
  float f=1.-smoothstep(band.x,band.y,rangeToRoot*(1.+.043*phase.x));
  // Bow a whole tuft out of the lens together. Measure the gap to its
  // tallest possible tip, so looking down from above leaves cover intact.
  if(rangeToRoot<2.8){
    vec3 gap=elderEye-root.xyz;
    gap.y=max(0.,gap.y-root.w*1.17);
    f*=smoothstep(.38,1.06+.3*root.w,length(gap));
  }
  mat2 turn=mat2(phase.x,phase.y,-phase.y,phase.x);
  vec3 leaf=position;
  // Front-to-back blades twist independently. Widening is measured in
  // world space, with a slow cap to avoid sheets of grass in the distance.
  float spread=1.+min(rangeToRoot,92.)*.031;
  // Distant bands can have very broad ribbons. Return them to their
  // true width while passing the camera.
  if(band.y>40.)spread*=mix(6.5/band.x,1.,smoothstep(2.,band.x*.48,rangeToRoot));
  leaf.xz=turn*(leaf.xz*form.x+rachis.zw*form.y*spread);
  vec2 wind=elderWind(root.xyz);
  float fast=sin(root.x*9.17-root.z*12.3-elderClock*6.6+position.x*13.);
  vec2 breeze=.29*wind+vec2(-.046,.057)*fast*(.26+.65*wind.x);
  float bendWeight=rachis.y*root.w;
  vec4 hit=readTracks(root.xz);
  float crush=max(.86*hit.z,hit.w*.97);
  float crop=crush*clamp(rachis.x*1.6,0.,1.);
  vec2 press=hit.xy*.69*rachis.x+vec2(.17,.12)*hit.w*rachis.x;
  vec3 corridor=animalClearance(root);
  press+=corridor.xy*rachis.x;
  crop=max(crop,corridor.z*clamp(rachis.x*1.6,0.,1.));
  vec3 staticLeaf=leaf*root.w+root.xyz;
  leaf.xz+=breeze*bendWeight+press;
  leaf.y*=1.-crop;
  leaf.y-=.56*dot(breeze,breeze)*bendWeight*(1.-crop);
  vec3 transformed=root.xyz+leaf*(root.w*f);
`;
const color=`
  float tip=rachis.x;
  vec3 objectNormal=normal;
  objectNormal.xz=turn*normal.xz-breeze*(.4+tip*.6)-press*.83;
  vGrassP=staticLeaf;
  float pigment=phase.z;
  float brightness=phase.w;
  if(band.z<.5){
    vec3 green=vec3(.052,.146,.019),chartreuse=vec3(.195,.241,.042);
    vec3 hay=vec3(.421,.288,.059);
    hay=mix(hay,vec3(.283,.107,.027),smoothstep(.79,1.,pigment));
    vec3 blade=mix(mix(green,chartreuse,smoothstep(.03,.61,pigment)),hay,smoothstep(.39,1.,pigment));
    float fleck=.075*sin(position.x*53.+position.z*35.)+.06*wind.x;
    vec3 tipColor=vec3(1.32,1.29,1.27)+fleck;
    vec3 occlusion=mix(vec3(.19,.196,.13),tipColor,pow(tip,1.37));
    vColor.rgb*=blade*occlusion;
  }
  if(band.z>.5&&band.z<1.5){
    vColor.rgb*=mix(vec3(.46,.68,.26),vec3(.86,.72,.47),min(1.,pigment));
    if(pigment>1.05)vColor.rgb*=vec3(1.23,.73,.58);
  }
  vColor.rgb*=brightness*(1.-.37*crop);
  vGrassLeaf=vec4(tip,form.z*f,band.z,max(0.,dot(normalize(objectNormal),normalize(vec3(-.25,.73,.54)))));
`;
const glint=`
  float top=vGrassLeaf.x;
  float head=1.-smoothstep(.1,.3,abs(vGrassLeaf.z-1.));
  float stalk=1.-step(1.5,vGrassLeaf.z);
  vec3 viewRay=normalize(cameraPosition-vGrassP);
  vec3 n=normalize(normal*mat3(viewMatrix));
  outgoingLight=elderLeafLight(outgoingLight,diffuseColor.rgb,n,vGrassP,.46+.55*top+.21*head,vGrassLeaf.y*top);
  #if NUM_DIR_LIGHTS > 0
    // Sun glancing along the culms and silky awns. Broad forward scatter
    // reads through the back of the blade, never through terrain shadows.
    float toward=max(0.,-dot(viewRay,elderSun));
    float rim=pow(toward,3.)*.19;
    float sheen=pow(max(0.,dot(n,normalize(elderSun+viewRay+vec3(0.,.008,0.)))),15.);
    vec3 gold=mix(vec3(.81,1.08,.37),vec3(1.,.79,.34),smoothstep(.0,.25,diffuseColor.r-diffuseColor.g));
    outgoingLight+=directLight.color*elderDay*stalk*top*top*gold*
      ((.013+.029*head)*sheen+rim*(.15+.22*head)*vGrassLeaf.w);
    // Roll off isolated highlights as stalks become subpixel, preserving
    // their hue and letting the pale flower clusters read above them.
    float peak=max(outgoingLight.r,max(outgoingLight.g,outgoingLight.b));
    float soft=smoothstep(1.3,7.,length(vGrassP-cameraPosition));
    outgoingLight/=1.+stalk*soft*(.14+.29*head)*max(peak-.58,0.);
  #endif
`;

function materials(band){
  const lit=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide});
  for(const m of [lit,depth]){
    m.customProgramCacheKey=()=>m===lit?'prairie-lit':'prairie-depth';
    m.onBeforeCompile=s=>{
      Object.assign(s.uniforms,foliageUniforms,traceUniforms,{band:{value:band}});
      s.vertexShader=windGLSL+traceGLSL+vertexInputs+s.vertexShader;
      if(m===lit){
        s.vertexShader=varyings+s.vertexShader
          .replace('#include <beginnormal_vertex>',bend+color)
          .replace('#include <begin_vertex>','');
        s.fragmentShader=varyings+lightGLSL+s.fragmentShader
          .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\n normal*=faceDirection;')
          .replace('#include <opaque_fragment>',glint+'\n#include <opaque_fragment>');
      }else s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',bend);
    };
  }
  return {lit,depth};
}

// Grass, tall seed heads and meadow flowers have separate frequency bands.
// A jittered lattice avoids gaps. The bands overlap and fade independently.
// radius / fade start / number of anchor rows per 8 m / maximum loaded rows
const schedules=[
  [12,7,62,57000],[27,18,32,71000],[61,41,16,81000],
  [127,88,9,96000],[217,152,5,86000],[13,7,17,9000],
  [33,20,17,20000],[44,25,11,3600]
];

function seedFor(i,j,k){
  return Math.imul(i,76875917)^Math.imul(j,1752391)^Math.imul(k+1,713733);
}
const dryMix=[0,1,3,4,5,6,7,8,10,12,13,14,15,16,18,19];
const woodMix=[9,17,21,22,23];
const marshMix=[1,4,7,11,13,20];
const grassMix=[2,3,5,6,8,10,12,13,14,15,16,18,19];
const chalkFlowers=[0,1,2,0,0,3,4,5,5,6,7,8,8,9,10,11,12,13,14,15,16,17,18,19,27,28,29,30,31];
const wetFlowers=[0,1,2,7,11,22,23,24,25,26,27];
const woodFlowers=[1,6,9,20,21,27,28,29];
const select=(a,t)=>a[min(a.length-1,floor(a.length*t))];
const deerFlowers=[0,0,1,1,2,3,4,5,5,5,6,8,10,11,14,17,24,27];
const proportions=[1,1,.91,.78,.73,1,.77,1];
function scatter(cell,k,site,land,surfaceAt,ecology,colonies,quality,heights){
  // Lower presets already have the inexpensive base meadow. Only add
  // the regional colonies and their natural trampling here.
  const grid=quality===3?schedules[k][2]:0,rand=stream(seedFor(cell.i,cell.j,k));
  const layers=k===6?4:k===7?flowers.length:1;
  const blocks=Array.from({length:layers},()=>[]);
  for(let j=0;j<grid;j++)for(let i=0;i<grid;i++){
    const x=(cell.i+(i+rand())/grid)*tile,z=(cell.j+(j+rand())/grid)*tile;
    const s=surfaceAt(x,z);
    if(!s||!(s.grass>.018)||s.y<.24||s.y>180)continue;
    if(k>=6&&land.trailAt(x,z)>.12)continue;
    // Exclude the final half metre beyond bare mud on the pond's low side.
    if(land.pondLevelAt&&land.pondLevelAt(x,z)>s.y-.074)continue;
    const habitat=colonies.field.sample(x,z,ecology.sample(x,z,site));
    const {sun,moisture,water,slope,altitude}=habitat;
    const open=smooth(.24,.74,sun);
    const showcase=1-smooth(30,74,hypot(x+200,z-810));
    const island=sin(x*.192+z*.301+sin(x*.347)*1.2)+.81*cos(z*.344-x*.152);
    const drift=sin(x*.921+z*.38+island*1.6)+.91*cos(x*.561-z*.806)+.61*sin(x*2.1-z*1.52);
    const low=smooth(-2.25,-.38,drift+.74*island);
    const growth=max(showcase,smooth(.26,.72,sun)*(.68+.32*low));
    const cover=sat((.43+.64*open+.19*growth)*(1-.76*slope-.54*altitude));
    const density=min(1,s.grass*1.30)*cover*(.51+.57*low);
    if(k===7){
      const cluster=sin(x*.69-z*.85+1.17*island)+cos(z*1.26+x*.63)+.82*sin(x*2.37+z*2.43);
      if(cluster<.79+rand()*.84||rand()>density*.89)continue;
    }else if(k===6){
      if(rand()>density*.79*smooth(-.62,1.3,drift+.31*island))continue;
    }else if(rand()>density)continue;
    const da=sin(x*.621-z*.455+1.2*island)*.19;
    const variety=sat(.49+.108*island+da+.055*drift+(rand()-.5)*.33);
    const mix=moisture>.68||water>.52?marshMix:sun<.42?woodMix:(s.tint>.57?dryMix:grassMix);
    const cultivar=select(mix,variety);
    const [,height,width,curl,ripeness,style]=grasses[cultivar];
    // Breezy blade fields interlock with low, sheltered wisps on grazed
    // ground. Height patterns are independent of both hue and species.
    const ridge=.5+.24*sin(.83*x+.61*z+.7*drift)+.25*cos(.57*x-.62*z-.37*island);
    const graze=habitat.bite*(1-showcase);
    const grazing=max(graze,showcase*(1-smooth(.73,3.52,hypot((x+197.2)*.91,(z-814.41)*.72))));
    let h=height*(.74+.43*rand())*(.51+.41*low)*(.80+.2*cover)*(.57+.51*ridge)*(1-.13*grazing-.23*graze);
    let dry=sat(.49*ripeness+.36*s.tint+.34*(.46-moisture)+.11*island+.081*drift+(rand()-.5)*.27);
    const brome=.38*sin(.79*x+.413*z+.85*cos(x*.5-z*.61))+.32*sin(z*1.11-.43*x)+.21*sin(x*1.48+.71*z);
    dry=sat(dry+growth*.148+.48*brome-.154*growth*smooth(.33,.75,cos(x*1.2-z*.62))-.2*graze);
    let shade=.85+.33*rand()+.047*island;
    let variant=0;
    if(k===5){dry=.86+rand()*.14;shade*=.74;}
    if(k===6){
      if(grazing>.48&&rand()<.91)continue;
      variant=style;h=min(1.07,.29+.91*h);
    }
    if(k===7){
      const palette=showcase>.51&&rand()>.09?deerFlowers:moisture>.65?wetFlowers:sun<.49?woodFlowers:chalkFlowers;
      const flowerMix=.5+.186*sin(.486*x+.35*z)+.21*cos(.671*z-.89*x)+.096*sin(x*1.74+2.3*z);
      variant=select(palette,rand()<.16?rand():sat(flowerMix+.049*rand()));
      if(showcase<.2&&rand()<.21){
        if(s.y<11&&water>.53&&habitat.damp<.1&&hypot(x,z)>530)variant=35;
        else if(moisture>.69)variant=34;
        else if(sun<.46)variant=33;
        else if(s.tint>.49||moisture<.29)variant=32;
      }
      h=flowers[variant][1]*(.72+.32*rand())*(1-.42*grazing);
      shade=.89+rand()*.21;
    }
    const angle=rand()*tau;
    const y=heights?heights[blocks[variant].length/12]:
      ((k<=1||k>=5)&&land.fineHeight?land.fineHeight(x,z):s.y)-(k===5?.009:.036);
    blocks[variant].push(x,y,z,h,cos(angle),sin(angle),dry,shade,
      k>=6?1:curl,k>=6?1:width/6*proportions[k],moisture,0);
  }
  if(k>=6){
    const ear=k===6;
    for(const [x0,z0,r,h0,kind,n,seed,authored] of colonies.at(cell.i,cell.j)){
      if(ear!==(kind<0))continue;
      const roll=stream(authored?floor(ear?x0*333+z0*131:x0*157+z0*389):seed);
      for(let j=0;j<n;j++){
        const u=j*2.4+roll(),d=r*sqrt((j+roll())/n);
        const h=h0*(ear?.81+roll()*.24:.76+roll()*.39);
        const x=x0+d*cos(u),z=z0+d*sin(u),a=roll()*tau;
        const keep=authored||roll()<seedRetention[quality];
        if(!keep)continue;
        const s=surfaceAt(x,z);
        if(!s||s.grass<.17||s.y<=.35||land.pondLevelAt?.(x,z)>s.y-.074)continue;
        const env=colonies.field.sample(x,z,ecology.sample(x,z,site));
        if(!authored&&(env.bite>.8||land.trailAt(x,z)>.12))continue;
        const y=land.fineHeight?.(x,z)??s.y;
        const variant=!ear?kind:authored?(j%4?0:1):-kind-2;
        const dry=!ear?.5:authored?(j%3?1.14:.96):.96+.16*cos(a)-.59*env.moisture;
        const light=authored?(ear?.87:.96):.97+.1*sin(a);
        blocks[variant].push(x,y-.035,z,h,cos(a),sin(a),dry,light,1,1,env.moisture,0);
      }
    }
  }
  return blocks.map(arr=>arr.length?new Float32Array(arr):null);
}

export function createPrairie(scene,land,surfaceAt,ecology,woodland){
  const garden=new T.Group();
  garden.name='Hay meadows';
  (scene.getObjectByName('Ground cover')||scene).add(garden);
  garden.visible=false;
  const pressed=createTracks(woodland),colonies=meadowDrifts(land,ecology,woodland);
  const cells=new Map(),clip=new T.Matrix4(),frustum=new T.Frustum(),ball=new T.Sphere();
  let visits,activeCells=[],lastQuality;
  const cachedBytes=new Float64Array(schedules.length);
  const sets=[];
  const oldButterflies=scene.getObjectByName('Butterflies');
  function build(k){
    const [reach,start,,cap]=schedules[k];
    const kind=k===6?1:k===7?2:0;
    const band=new T.Vector3(start,reach,kind);
    const {lit,depth}=materials(band);
    const variants=k===6?4:k===7?flowers.length:1;
    const batches=[];
    for(let i=0;i<variants;i++){
      const geo=k===6?seedhead(i):k===7?flower(i):sheaf(k);
      const mesh=new T.Mesh(geo,lit);
      mesh.name=k===7?flowers[i][0]:k===6?['Cloud panicles','Oat spikelets','Foxtail ears','Bearded barley'][i]:
        ['Fine grass','Tall sward','Hillside grass','Far drifts','Distant grass','Dry thatch'][k];
      mesh.customDepthMaterial=depth;
      mesh.castShadow=k===1||k>=6;
      mesh.receiveShadow=true;
      mesh.frustumCulled=false;mesh.visible=false;
      const buffer=new T.InstancedInterleavedBuffer(new Float32Array(cap*12),12);
      buffer.setUsage(T.DynamicDrawUsage);
      for(const [name,index] of [['root',0],['phase',4],['form',8]])
        geo.setAttribute(name,new T.InterleavedBufferAttribute(buffer,4,index));
      geo.instanceCount=0;
      garden.add(mesh);
      batches.push({mesh,buffer,n:0,band});
    }
    return batches;
  }
  let last=new T.Vector3(1e6,1e6,1e6),rotation=new T.Quaternion(),zoom;
  const site={};
  function bytes(rows){
    if(!rows)return 0;
    if(rows instanceof Float32Array)return rows.byteLength;
    let size=0;
    for(const row of rows)if(row)size+=row.byteLength;
    return size;
  }
  function store(cell,k,rows){
    cachedBytes[k]+=bytes(rows)-bytes(cell.data[k]);
    return cell.data[k]=rows;
  }
  let retireTimer;
  function retireGrass(){
    retireTimer=undefined;
    // Each of the first six bands has one geometry and its own pair of
    // materials. Leave the shared flower and seed-head batches intact.
    for(let k=0;k<6;k++){
      const {mesh}=sets[k][0];
      mesh.removeFromParent();
      mesh.geometry.dispose();mesh.material.dispose();mesh.customDepthMaterial.dispose();
      sets[k]=undefined;
    }
    for(const cell of cells.values())for(let k=0;k<6;k++){
      const rows=cell.data[k];
      if(!rows||rows instanceof Float32Array)continue;
      // Scatter is deterministic except for fine heights read from the
      // view-dependent contact cache. Keep just those final Y values.
      const src=rows[0];
      let heights;
      if(src&&(k<=1||k===5)){
        heights=new Float32Array(src.length/12);
        for(let i=0;i<heights.length;i++)heights[i]=src[12*i+1];
      }
      store(cell,k,heights);
    }
    if(lastQuality===3)lastQuality=undefined;
  }
  function update(camera,time,dt,hour,quality){
    const pos=camera.position;
    const cinematic=quality===3,reach=meadowReach[quality];
    if(cinematic&&retireTimer!==undefined){
      clearTimeout(retireTimer);retireTimer=undefined;
    }else if(!cinematic&&sets[0]&&retireTimer===undefined){
      retireTimer=setTimeout(retireGrass,8000);
    }
    garden.visible=pos.y<(cinematic?404:225);
    if(oldButterflies)oldButterflies.material.visible=quality<2;
    pressed(pos,time,garden.visible);
    if(!garden.visible)return;
    if(quality>=2)visits??=pollinators(garden);
    const visit=()=>visits?.(activeCells,quality>=2?hour:0,quality);
    if(lastQuality===quality&&last.distanceToSquared(pos)<.015&&abs(rotation.dot(camera.quaternion))>.99999&&zoom===camera.projectionMatrix.elements[0]){
      visit();return;
    }
    if(lastQuality!==quality){
      for(const cell of cells.values()){
        store(cell,6,undefined);store(cell,7,undefined);cell.visitors=undefined;
      }
      lastQuality=quality;
    }
    last.copy(pos);rotation.copy(camera.quaternion);zoom=camera.projectionMatrix.elements[0];
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
    const ix=floor(pos.x/tile),iz=floor(pos.z/tile),visible=[];
    if(cells.size>3450)for(const [id,c] of cells)if(abs(c.i-ix)>30||abs(c.j-iz)>30){
      for(let k=0;k<c.data.length;k++)cachedBytes[k]-=bytes(c.data[k]);
      cells.delete(id);
    }
    const limit=cinematic?233:44*reach*1.05+8,span=cinematic?29:ceil(limit/tile);
    for(let j=iz-span;j<=iz+span;j++)for(let i=ix-span;i<=ix+span;i++){
      const x=(i+.5)*tile,z=(j+.5)*tile,id=i+j*4096;
      const dx=x-pos.x,dz=z-pos.z,d2=dx*dx+dz*dz;
      if(d2>limit**2)continue;
      let c=cells.get(id);
      if(!c){
        c={i,j,y:land.heightAt(x,z),data:[]};
        cells.set(id,c);
      }
      const d=sqrt(d2+(c.y-pos.y)**2);
      if(d>limit||c.y< -7)continue;
      ball.center.set(x,c.y+.45,z);ball.radius=9;
      if(!frustum.intersectsSphere(ball))continue;
      c.dist=d;
      visible.push(c);
    }
    visible.sort((a,b)=>a.dist-b.dist);
    const planes=frustum.planes;
    for(let k=0;k<schedules.length;k++){
      if(!cinematic&&k<6){
        if(sets[k])for(const batch of sets[k])batch.mesh.visible=false;
        continue;
      }
      const set=sets[k]??=build(k);
      const end=schedules[k][0]*reach*1.05;
      set[0].band.set(schedules[k][1]*reach,schedules[k][0]*reach,set[0].band.z);
      for(const batch of set)batch.n=0;
      for(const cell of visible){
        if(cell.dist>end+8)break;
        let blocks=cell.data[k];
        if(!blocks||blocks instanceof Float32Array){
          blocks=store(cell,k,scatter(cell,k,site,land,surfaceAt,ecology,colonies,quality,blocks));
        }
        for(let j=0;j<blocks.length;j++){
          const src=blocks[j];
          if(!src)continue;
          const target=set[j],out=target.buffer.array;
          let n=target.n;
          if(k>1&&cell.dist<end-7&&n+src.length<=out.length){out.set(src,n);n+=src.length;}
          else for(let a=0;a<src.length&&n+12<=out.length;a+=12){
            const d=(src[a]-pos.x)**2+(src[a+1]-pos.y)**2+(src[a+2]-pos.z)**2;
            if(d>=end*end)continue;
            if(k<=1){
              let outside=false;
              for(let m=0;m<4;m++){
                const p=planes[m],v=p.normal;
                if(v.x*src[a]+v.y*(src[a+1]+.32)+v.z*src[a+2]+p.constant< -1.26){
                  outside=true;break;
                }
              }
              if(outside)continue;
            }
            for(let b=a;b<a+12;b++)out[n++]=src[b];
          }
          target.n=n;
        }
      }
      for(const {mesh,buffer,n} of set){
        mesh.visible=!!n;
        mesh.geometry.instanceCount=n/12;
        if(n){buffer.clearUpdateRanges();buffer.addUpdateRange(0,n);buffer.needsUpdate=true;}
      }
    }
    activeCells=visible;
    visit();
  }
  return {update,cachedBytes};
}
