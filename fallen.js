import * as T from 'three';
import {texture} from './terrain.js';
import {nearbyTrees} from './woodlandFlora.js';

// Photogrammetry source and author links are in Guide.md. Each entry uses
// accessor offsets from the glTF rather than a second model loader.
const library=[{"key":"understory/tree_stump_01","meshes":[[[0,22472],[449440,22472],[269664,22472],[719104,123138]]]},{"key":"understory/dead_tree_trunk","meshes":[[[0,52593],[1051860,52593],[631116,52593],[1682976,305406]]]},{"key":"understory/bark_debris_01","meshes":[[[0,22878],[274536,22878],[549072,22878],[732096,115464]],[[963024,28720],[1307664,28720],[1652304,28720],[1882064,145866]],[[2173796,39748],[2650772,39748],[3127748,39748],[3445732,195186]],[[3836104,24555],[4130764,24555],[4425424,24555],[4621864,123702]]]}];
async function scannedTimber({key,meshes}){
  const file=key+'.bin';
  const [buffer,map,normalMap,arm]=await Promise.all([
    fetch('assets/'+file).then(r=>{if(!r.ok)throw Error(file);return r.arrayBuffer()}),
    texture(key+'_diff.webp',false,true),texture(key+'_nor_gl.webp',false),texture(key+'_arm.webp',false)
  ]);
  // These scans load only on the first Cinematic visit. All four requests
  // have settled, including any original-image fallback.
  if(globalThis.elderRelease){
    globalThis.elderRelease('assets/'+file);
    for(const t of [map,normalMap,arm]){
      globalThis.elderRelease('assets/'+t.name);
      globalThis.elderRelease('assets-ktx/'+t.name+'.ktx2');
    }
  }
  const material=new T.MeshStandardMaterial({map,normalMap,aoMap:arm,roughnessMap:arm,roughness:.97,color:0xe0dacc});
  return meshes.map(layout=>{
    const geometry=new T.BufferGeometry();
    for(const [j,k] of ['position','normal','uv'].entries()){
      const [start,n]=layout[j],size=j===2?2:3;
      geometry.setAttribute(k,new T.BufferAttribute(new Float32Array(buffer,start,n*size),size));
    }
    const [start,n]=layout[3];
    geometry.setIndex(new T.BufferAttribute(new Uint16Array(buffer,start,n),1));
    geometry.computeBoundingSphere();
    return {geometry,material};
  });
}

// Select downed timber inside existing blocked tree footprints. It is
// static in island coordinates and never stretches over wildlife paths.
export function forestFloor(scene,land,woodland){
  const group=new T.Group();group.name='Forest floor • scanned wood';scene.add(group);
  let assets=null,started=false;
  const {sin,cos,sqrt,abs}=Math;
  const nearby=[],cache=new Map();
  const floor=land.fineHeight||land.heightAt;
  const blocked=(x,z)=>!woodland.nav.walkable(x,z)&&land.trailAt(x,z)<.06;
  const scan=(tree,i)=>{
    const {x,z,h}=tree;
    if(h<6||tree.y<1||tree.y>130||land.trailAt(x,z)>.04||!blocked(x,z))return;
    const n=tree.seed*123.42+i*.763;
    const angle=n*4.971,r=.3+h*.026;
    const size=.76+.48*(n%1);
    const type=i%6===0?1:i%3===0?0:2;
    const dir=angle+1.25;
    const dx=cos(dir),dz=sin(dir);
    const u=x+r*cos(angle),v=z+r*sin(angle);
    let scale=size;
    if(type===0)scale*=.87;
    if(type===1)scale*=.82;
    const half=type===1?1.5*scale:type===0?.53*scale:.13;
    const h0=floor(u,v),h1=floor(u-dx*half,v-dz*half),h2=floor(u+dx*half,v+dz*half);
    if(!blocked(u,v)||!blocked(u-dx*half,v-dz*half)||!blocked(u+dx*half,v+dz*half)||
       abs(h1+h2-2*h0)>.085||abs(h1-h2)>.57*half||h0<land.pondLevelAt(u,v)+.25)return;
    const list=assets[type],item=list[i%list.length];
    const model=new T.Mesh(item.geometry,item.material);
    model.position.set(u,h0-(type===0?.069:type===1?.021:.008),v);
    model.rotation.set(0,-dir,Math.atan2(h2-h1,half*2),'YXZ');
    model.scale.setScalar(scale);model.castShadow=type!==2;model.receiveShadow=true;
    model.name=['Weathered stump','Fallen trunk','Loose bark'][type];
    model.updateMatrix();model.matrixAutoUpdate=false;
    return model;
  };
  const previous=new T.Vector3(1e6,1e6,1e6);
  return (camera,active)=>{
    group.visible=active;
    if(!active)return;
    if(!started){
      started=true;Promise.all(library.map(scannedTimber)).then(value=>{assets=value});
    }
    if(!assets||camera.position.distanceToSquared(previous)<4)return;
    previous.copy(camera.position);nearby.length=0;
    nearbyTrees(land.trees,previous,25,(t,i,d2)=>{
      const d=sqrt(d2);
      if(d<(i%6===0?25:i%3===0?19:11))nearby.push({t,d,i});
    });
    nearby.sort((a,b)=>a.d-b.d);
    group.clear();
    for(const {t,i} of nearby){
      if(!cache.has(t))cache.set(t,scan(t,i));
      const model=cache.get(t);
      if(model)group.add(model);
      if(group.children.length>=12)break;
    }
    if(cache.size>480)cache.clear();
  };
}
