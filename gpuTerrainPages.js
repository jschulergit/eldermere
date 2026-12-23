import {bind} from './gpuShared.js';

// 1,966,080 texels along each virtual axis at the finest scale, with 12
// mips. Each 128 KiB physical page contains two RGBA8 tiles. The budget
// controls only this working set. The survey and scan library are shared
// source data, as are the small near-camera displacement tiles.
const tile=128,levels=12,first=.15625,columns=16,ring=32,maxJobs=12;
const bounded=(x,a,b)=>Math.max(a,Math.min(b,x));

function requests(camera,land,reach,resident){
  // Demand pages from the view cone instead of touching the whole island.
  // One extra tile on each side and stale-page retention cover fast turns.
  const {x,y,z}=camera.position;
  const m=camera.matrixWorldInverse.elements,p=camera.projectionMatrix.elements;
  const sx=1/Math.abs(p[0]),sy=1/Math.abs(p[5]);
  const rx=Math.hypot(1,sx),ry=Math.hypot(1,sy);
  const jobs=[];
  for(let l=0,size=first;l<levels;l++,size*=2){
    const side=16384>>l;
    const cx=Math.floor((x+1280)/size),cz=Math.floor((z+1280)/size);
    const radius=Math.ceil(reach*2+1.25);
    const far=(2*reach+1.2)*size,near=Math.max(0,.5*reach-1.1)*size;
    const r=size*.87+Math.min(2,size*.47);
    for(let j=Math.max(cz-radius,0);j<=Math.min(side-1,cz+radius);j++){
      const wz=(j+.5)*size-1280,dz=wz-z;
      for(let i=Math.max(cx-radius,0);i<=Math.min(side-1,cx+radius);i++){
        const wx=(i+.5)*size-1280,dx=wx-x;
        if(dx*dx+dz*dz>far*far)continue;
        const h=land.heightAt(wx,wz),dy=h-y;
        if(h< -r)continue;
        const dist2=dx*dx+dy*dy+dz*dz;
        if(dist2>far*far||dist2<near*near)continue;
        const f=-(dx*m[2]+dy*m[6]+dz*m[10]);
        if(f< -r)continue;
        const px=Math.abs(dx*m[0]+dy*m[4]+dz*m[8]);
        const py=Math.abs(dx*m[1]+dy*m[5]+dz*m[9]);
        if(px>f*sx+rx*r||py>f*sy+ry*r)continue;
        const id=l*268435456+j*16384+i;
        const page=resident.get(id);
        // Preserve existing leases at the edge of the view and prefer
        // nearby detail over distant or almost invisible tiles.
        const error=Math.abs(Math.log2(Math.max(.01,Math.sqrt(dist2)/(size*reach))));
        const excess=Math.max(0,px-f*sx,py-f*sy)/r;
        const order=error+l*.031+excess*.55-(page ? .14 : 0);
        jobs.push({id,x:i,z:j,l,page,order});
      }
    }
  }
  jobs.sort((a,b)=>a.order-b.order);
  return jobs;
}

export function createTerrainCache(d,land,stats,{bakeLayout,drawLayout,main,shadow}){
  const usage=GPUBufferUsage.COPY_DST|GPUBufferUsage.STORAGE;
  const batch=new Uint32Array(maxJobs*4);
  const slots=new Uint32Array(levels*ring*ring);
  const jobs=d.createBuffer({label:'Terrain material bake requests',usage,size:batch.byteLength});
  const table=d.createBuffer({label:'Virtual terrain texture mappings',usage,size:slots.byteLength});
  const resident=new Map();
  let pool,colour,detail,bakeGroup,drawGroup,shadowGroup,reach;
  let age=0,prior=null,pending=true;

  function resize(vtMB){
    const capacity=vtMB*8;
    const size=[columns*tile,capacity/columns*tile];
    colour?.destroy();detail?.destroy();
    const atlas=label=>d.createTexture({label,format:'rgba8unorm',size,
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING});
    colour=atlas('Ground albedo and roughness cache');
    detail=atlas('Ground normal, occlusion and moisture cache');
    const layers=[colour.createView(),detail.createView()];
    bakeGroup=bind(d,bakeLayout,[{buffer:jobs},...layers]);
    drawGroup=bind(d,drawLayout,[{buffer:main},{buffer:table},...layers]);
    shadowGroup=shadow.map(buffer=>bind(d,drawLayout,[{buffer},{buffer:table},...layers]));
    resident.clear();
    slots.fill(0);d.queue.writeBuffer(table,0,slots);
    pool=Array.from({length:capacity},(_,slot)=>({slot,age:-1,id:null}));
    Object.assign(stats,{vtMB,capacity,pages:0,uploads:0,evicted:0});
    prior=null;pending=true;
  }

  function update({camera,vtMB}){
    const budget=bounded(2*Math.floor((+vtMB||48)/2),16,128);
    if(budget!==stats.vtMB)resize(budget);
    stats.uploads=0;
    const eye=camera.position,view=camera.matrixWorld.elements;
    const p=camera.projectionMatrix.elements;
    // Wider views need more tiles at a given distance. Increase the radius
    // continuously with the square root of the physical page count.
    reach=bounded(Math.sqrt(pool.length/42*bounded(.65*Math.abs(p[5]),.6,2)),1.4,6.25);
    if(!pending&&prior&&Math.hypot(eye.x-prior.x,eye.y-prior.y,eye.z-prior.z)<.07&&
      prior.fov===p[5]&&prior.aspect===p[0]&&
      view[8]*prior.vx+view[9]*prior.vy+view[10]*prior.vz>.9997&&
      view[4]*prior.ux+view[5]*prior.uy+view[6]*prior.uz>.9997){
      stats.hits=Math.min(stats.capacity,stats.demand);
      return reach;
    }
    prior={x:eye.x,y:eye.y,z:eye.z,vx:view[8],vy:view[9],vz:view[10],
      ux:view[4],uy:view[5],uz:view[6],fov:p[5],aspect:p[0]};
    age++;
    const wanted=requests(camera,land,reach,resident);
    const count=Math.min(wanted.length,pool.length);
    let misses=0;
    for(let i=0;i<count;i++){
      const lease=wanted[i].page;
      if(lease)lease.age=age;
      else misses++;
    }
    pending=misses>maxJobs;
    stats.demand=wanted.length;
    stats.hits=count-misses;
    if(!misses)return reach;
    // Current requests are pinned. Select the oldest remaining slots.
    const free=pool.filter(p=>p.age!==age).sort((a,b)=>a.age-b.age);
    let n=0;
    for(let i=0;i<count&&n<maxJobs;i++){
      const item=wanted[i];
      if(item.page)continue;
      const slot=free[n],{x,z,l,id}=item;
      if(slot.id!==null){
        resident.delete(slot.id);stats.evicted++;
        if((slots[slot.index]&4095)===slot.slot+1)slots[slot.index]=0;
      }
      // The 5 low bits on each axis directly index a toroidal window.
      // Store the high bits too, so teleports cannot reuse the wrong tile.
      const index=l*1024+(z&31)*32+(x&31);
      const previous=(slots[index]&4095)-1;
      if(previous>=0){
        const old=pool[previous];
        resident.delete(old.id);
        old.id=null;old.age=-1;stats.evicted++;
      }
      slots[index]=((x>>5)<<21)|((z>>5)<<12)|(slot.slot+1);
      slot.id=id;slot.index=index;slot.age=age;
      resident.set(id,slot);
      batch.set([x,z,l,slot.slot],4*n);
      n++;
    }
    stats.pages=resident.size;
    stats.uploads=n;
    d.queue.writeBuffer(table,0,slots);
    d.queue.writeBuffer(jobs,0,batch,0,4*n);
    return reach;
  }
  return {update,
    bake(pass,pipeline){
      if(!stats.uploads)return;
      pass.setPipeline(pipeline);
      pass.setBindGroup(2,bakeGroup);
      pass.dispatchWorkgroups(tile/8,tile/8,stats.uploads);
    },
    bindings(shadowPass){return shadowPass?shadowGroup[shadowPass-1]:drawGroup;},
    destroy(){colour?.destroy();detail?.destroy();jobs.destroy();table.destroy();}
  };
}
