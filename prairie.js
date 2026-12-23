import * as T from 'three';
import {foliageUniforms,windGLSL,lightGLSL} from './foliage.js';
import {stream,grasses,flowers,sheaf,seedhead,flower} from './pasturePlants.js';
import {traceUniforms,traceGLSL,createTracks} from './swardTracks.js';
import {pollinators} from './nectar.js';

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
  if(animalEye.w>.0){
    vec2 path=animalEye.xz-elderEye.xz;
    vec2 q=root.xz-elderEye.xz;
    float t=clamp(dot(q,path)/max(dot(path,path),.00001),0.,1.);
    crop=max(crop,.89*(1.-smoothstep(.17,.49,length(q-path*t))));
  }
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
// Introduced seed sources around the low, grazed hollow at Deer Pond.
// Grass and insects treat these as ordinary flowers even after a revisit.
const drifts=[
  [-196.26,815.18,6,4,.752,.235],[-196.62,815.63,5,2,.678,.156],
  [-196.08,814.63,24,3,.762,.193],[-196.79,814.76,2,2,.607,.19],
  [-195.08,814.8,5,5,.83,.31],[-194.44,814.34,24,4,1.04,.43],
  [-194.73,813.66,0,4,.88,.29],[-195.29,812.51,1,7,.9,.58],
  [-195.93,811.95,2,7,.86,.63],[-196.34,813.14,17,6,.79,.58],
  [-199.16,813.77,3,7,.74,.52],[-199.68,814.32,27,4,.6,.4],
  [-199.65,810.6,0,12,1.05,.7],[-199.28,810.36,1,9,.89,.75],
  [-201.28,809.43,0,14,.91,.93],[-195.47,810.34,14,6,.86,.71],
  [-193.29,812.07,1,7,.94,.62],[-192.06,810.52,5,8,.89,.62],
  [-201.69,812.24,11,9,.75,.81],[-199.3,815.67,7,4,.64,.53]
];
const woodrush=[
  [-199.85,814.08,.48,23,.97],[-198.9,815.57,.41,9,.65],
  [-199.4,811.5,.69,22,1.04],[-200.7,809.69,.79,38,1.07],
  [-195.3,811.88,.43,14,1],[-194.32,810.7,.53,14,.98],
  [-195.12,814.04,.42,11,.82],[-194.34,814.47,.61,14,.92]
];
const proportions=[1,1,.91,.78,.73,1,.77,1];
function scatter(cell,k,site,land,surfaceAt,ecology){
  const grid=schedules[k][2],rand=stream(seedFor(cell.i,cell.j,k));
  const layers=k===6?4:k===7?flowers.length:1;
  const blocks=Array.from({length:layers},()=>[]);
  for(let j=0;j<grid;j++)for(let i=0;i<grid;i++){
    const x=(cell.i+(i+rand())/grid)*tile,z=(cell.j+(j+rand())/grid)*tile;
    const s=surfaceAt(x,z);
    if(!s||!(s.grass>.018)||s.y<.24||s.y>180)continue;
    // Exclude the final half metre beyond bare mud on the pond's low side.
    if(land.pondLevelAt&&land.pondLevelAt(x,z)>s.y-.074)continue;
    const habitat=ecology.sample(x,z,site);
    const {sun,moisture,water,slope,altitude}=habitat;
    const open=smooth(.24,.74,sun);
    const showcase=1-smooth(30,74,hypot(x+200,z-810));
    const island=sin(x*.192+z*.301+sin(x*.347)*1.2)+.81*cos(z*.344-x*.152);
    const drift=sin(x*.921+z*.38+island*1.6)+.91*cos(x*.561-z*.806)+.61*sin(x*2.1-z*1.52);
    const low=smooth(-2.25,-.38,drift+.74*island);
    const cover=sat((.43+.64*open+.19*showcase)*(1-.76*slope-.54*altitude));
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
    const grazing=showcase*(1-smooth(.73,3.52,hypot((x+197.2)*.91,(z-814.41)*.72)));
    let h=height*(.74+.43*rand())*(.51+.41*low)*(.80+.2*cover)*(.57+.51*ridge)*(1-.13*grazing);
    let dry=sat(.49*ripeness+.36*s.tint+.34*(.46-moisture)+.11*island+.081*drift+(rand()-.5)*.27);
    const brome=.38*sin(.79*x+.413*z+.85*cos(x*.5-z*.61))+.32*sin(z*1.11-.43*x)+.21*sin(x*1.48+.71*z);
    dry=sat(dry+showcase*.148+.48*brome-.154*showcase*smooth(.33,.75,cos(x*1.2-z*.62)));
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
      h=flowers[variant][1]*(.72+.32*rand())*(1-.42*grazing);
      shade=.89+rand()*.21;
    }
    const angle=rand()*tau;
    const y=(k<=1||k>=5)&&land.fineHeight?land.fineHeight(x,z):s.y;
    blocks[variant].push(x,y-(k===5?.009:.036),z,h,cos(angle),sin(angle),dry,shade,
      k>=6?1:curl,k>=6?1:width/6*proportions[k],moisture,0);
  }
  if(k===6&&abs(cell.i*tile+200)<18&&abs(cell.j*tile-813)<18){
    for(const [x0,z0,r,n,h0] of woodrush){
      const roll=stream(floor(x0*333+z0*131));
      for(let j=0;j<n;j++){
        const u=j*2.4+roll(),d=r*sqrt((j+roll())/n),h=h0*(.81+roll()*.24);
        const x=x0+d*cos(u),z=z0+d*sin(u),a=roll()*tau;
        if(floor(x/tile)!==cell.i||floor(z/tile)!==cell.j)continue;
        const s=surfaceAt(x,z);
        if(!s||s.grass<.24)continue;
        const y=land.fineHeight?.(x,z)??s.y;
        blocks[j%4?0:1].push(x,y-.032,z,h,cos(a),sin(a),j%3?1.14:.96,.87,1,1,.54,0);
      }
    }
  }
  if(k===7&&abs(cell.i*tile+200)<18&&abs(cell.j*tile-813)<18){
    for(const [x0,z0,variant,n,h0,r] of drifts){
      const roll=stream(floor(x0*157+z0*389));
      for(let j=0;j<n;j++){
        const u=j*2.4+roll(),d=r*sqrt((j+roll())/n),h=h0*(.76+roll()*.39);
        const x=x0+d*cos(u),z=z0+d*sin(u),a=roll()*tau;
        if(floor(x/tile)!==cell.i||floor(z/tile)!==cell.j)continue;
        const s=surfaceAt(x,z);
        if(!s||s.grass<.17)continue;
        const y=land.fineHeight?.(x,z)??s.y;
        blocks[variant].push(x,y-.035,z,h,cos(a),sin(a),.5,.96,1,1,.56,0);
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
  const pressed=createTracks(woodland);
  const cells=new Map(),clip=new T.Matrix4(),frustum=new T.Frustum(),ball=new T.Sphere();
  let sets,visits,activeCells=[];
  const oldButterflies=scene.getObjectByName('Butterflies');
  function build(){
    return schedules.map(([reach,start,grid,cap],k)=>{
      const kind=k===6?1:k===7?2:0;
      const {lit,depth}=materials(new T.Vector3(start,reach,kind));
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
        batches.push({mesh,buffer,n:0});
      }
      return batches;
    });
  }
  let last=new T.Vector3(1e6,1e6,1e6),rotation=new T.Quaternion(),zoom;
  const site={};
  function update(camera,time,dt,hour,quality){
    const pos=camera.position;
    garden.visible=quality===3&&pos.y<404;
    if(oldButterflies)oldButterflies.material.visible=quality!==3;
    pressed(pos,time,garden.visible);
    if(!garden.visible)return;
    sets??=build();
    visits??=pollinators(garden);
    if(last.distanceToSquared(pos)<.015&&abs(rotation.dot(camera.quaternion))>.99999&&zoom===camera.projectionMatrix.elements[0]){
      visits(activeCells,hour);return;
    }
    last.copy(pos);rotation.copy(camera.quaternion);zoom=camera.projectionMatrix.elements[0];
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
    const ix=floor(pos.x/tile),iz=floor(pos.z/tile),visible=[];
    if(cells.size>3450)for(const [id,c] of cells)if(abs(c.i-ix)>30||abs(c.j-iz)>30)cells.delete(id);
    for(let j=iz-29;j<=iz+29;j++)for(let i=ix-29;i<=ix+29;i++){
      const x=(i+.5)*tile,z=(j+.5)*tile,id=i+j*4096;
      const dx=x-pos.x,dz=z-pos.z,d2=dx*dx+dz*dz;
      if(d2>233**2)continue;
      let c=cells.get(id);
      if(!c){
        c={i,j,y:land.heightAt(x,z),data:[]};
        cells.set(id,c);
      }
      const d=sqrt(d2+(c.y-pos.y)**2);
      if(d>233||c.y< -7)continue;
      ball.center.set(x,c.y+.45,z);ball.radius=9;
      if(!frustum.intersectsSphere(ball))continue;
      c.dist=d;
      visible.push(c);
    }
    visible.sort((a,b)=>a.dist-b.dist);
    const planes=frustum.planes;
    for(const [k,set] of sets.entries()){
      const end=schedules[k][0]*1.05;
      for(const batch of set)batch.n=0;
      for(const cell of visible){
        if(cell.dist>end+8)break;
        const blocks=cell.data[k]??=scatter(cell,k,site,land,surfaceAt,ecology);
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
    visits(activeCells,hour);
  }
  return {update};
}
