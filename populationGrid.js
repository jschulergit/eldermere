// Sparse 80-metre tiles. Distances are to the nearest point on the tile's
// terrain bounds, so a shared edge belongs to both adjacent tiles.
export const tileSize=80,enterDistance=156,leaveDistance=192;
const {floor,min,max}=Math;
export function boundsDistance2(p,t){
  const dx=max(0,t.x0-p.x,p.x-t.x1),dz=max(0,t.z0-p.z,p.z-t.z1);
  const dy=Number.isFinite(p.y)?max(0,t.low-p.y,p.y-t.high):0;
  return dx*dx+dy*dy+dz*dz;
}
const key=(x,z)=>x+z*128;
const index=v=>floor(v/tileSize);
export function populationGrid(land,records,spawn,retire){
  const tiles=new Map(),active=new Set(),animals=[];
  const stats={activated:0,retired:0,peak:0};
  function section(x,z){
    const i=index(x),j=index(z),id=key(i,j);
    let t=tiles.get(id);
    if(t)return t;
    const x0=i*tileSize,z0=j*tileSize,x1=x0+tileSize,z1=z0+tileSize;
    let low=Infinity,high=-Infinity;
    for(let u=x0;u<=x1;u+=5)for(let v=z0;v<=z1;v+=5){
      const h=land.heightAt(u,v);
      low=min(low,h);high=max(high,h);
    }
    t={id,x0,z0,x1,z1,low:low-4,high:high+4,records:new Set()};
    tiles.set(id,t);
    return t;
  }
  for(const r of records){
    r.tile=section(r.x,r.z);r.tile.records.add(r);
  }
  function load(r){
    if(r.live)return;
    const a=spawn(r);
    a.record=r;r.live=a;a.slot=animals.length;
    animals.push(a);stats.activated++;
  }
  function unload(r){
    const a=r.live;
    if(!a)return;
    retire(r,a);
    // The live array stays densely packed even during a rapid map jump.
    const last=animals.pop();
    if(last!==a){animals[a.slot]=last;last.slot=a.slot;}
    r.live=null;a.slot=-1;stats.retired++;
  }
  // Assign a moving animal to the tile under its feet. A traveller in
  // the outer band can stay live there without waking other residents.
  const travellers=new Set();
  function relocate(a){
    const r=a.record,t=r.tile;
    if(a.x>=t.x0&&a.x<t.x1&&a.z>=t.z0&&a.z<t.z1)return;
    t.records.delete(r);
    r.tile=section(a.x,a.z);r.tile.records.add(r);
    if(active.has(r.tile))travellers.delete(r);
    else travellers.add(r);
  }
  function refresh(eye){
    const before=stats.activated+stats.retired;
    const outer=leaveDistance**2;
    for(const t of active){
      if(boundsDistance2(eye,t)<=outer)continue;
      active.delete(t);
      for(const r of t.records)unload(r);
    }
    for(const r of travellers){
      if(boundsDistance2(eye,r.tile)>outer){
        unload(r);travellers.delete(r);
      }
    }
    const left=index(eye.x-enterDistance)-1,right=index(eye.x+enterDistance);
    const top=index(eye.z-enterDistance)-1,bottom=index(eye.z+enterDistance);
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++){
      const t=tiles.get(key(i,j));
      if(!t||active.has(t)||boundsDistance2(eye,t)>enterDistance**2)continue;
      active.add(t);
      for(const r of t.records){travellers.delete(r);load(r);}
    }
    stats.peak=max(stats.peak,animals.length);
    return before!==stats.activated+stats.retired;
  }
  return {animals,active,tiles,refresh,relocate,stats};
}
