import {towns,bridges} from './routes.js';

// Cell centres coincide with every second terrain vertex. A cell occupies
// four terrain quads, so checking all eight triangles certifies the entire
// footprint, including the edges that shortcuts between waypoints can cross.
const half=1280,step=2.5,s=step/2,width=1025,n=width*width;
const {abs,min,max,floor,ceil,round}=Math;
const x=id=>(id%width)*step-half,z=id=>floor(id/width)*step-half;
const trunk=t=>max(.12,.026*(t.h||10));
const grade=.68,dry=.01;
const cardinal=2500,diagonal=3536;
function cell(X,Z){
  if(!(abs(X)<=half&&abs(Z)<=half))return -1;
  return round((X+half)/step)+width*round((Z+half)/step);
}

// Use the same diagonal as terrain.heightAt. Differences in height give the
// horizontal gradient components on each of the two planar triangles.
const limit=(s*grade)**2;
function pass(a,b,c,d){
  return (a-b)**2+(a-c)**2<=limit&&(d-b)**2+(d-c)**2<=limit;
}
function terrainCells(land,region,height){
  const at=land.heightAt;
  for(let j=1;j<width-1;j++){
    const Z=j*step-half;
    for(let i=1;i<width-1;i++){
      const X=i*step-half,id=i+width*j;
      const h=height[id]=at(X,Z);
      if(!(h>dry))continue;
      const l=at(X-s,Z),r=at(X+s,Z),u=at(X,Z-s),d=at(X,Z+s);
      const ul=at(X-s,Z-s),ur=at(X+s,Z-s),dl=at(X-s,Z+s),dr=at(X+s,Z+s);
      if(min(l,r,u,d,ul,ur,dl,dr)<=dry)continue;
      if(pass(ul,u,l,h)&&pass(u,ur,h,r)&&pass(l,h,dl,d)&&pass(h,r,d,dr))region[id]=1;
    }
  }
}

// Reserve only built plots and bridge approaches. The roads themselves
// remain crossable, so the trade routes do not divide the woodland.
function structures(block){
  function rect(X,Z,a,b,yaw=0){
    const c=Math.cos(yaw),q=Math.sin(yaw);
    const pad=s*(abs(c)+abs(q))+.45;
    const r=max(a,b)*1.42+pad;
    for(let j=max(0,floor((Z-r+half)/step));j<=min(width-1,ceil((Z+r+half)/step));j++){
      for(let i=max(0,floor((X-r+half)/step));i<=min(width-1,ceil((X+r+half)/step));i++){
        const dx=i*step-half-X,dz=j*step-half-Z;
        if(abs(dx*c-dz*q)<=a+pad&&abs(dx*q+dz*c)<=b+pad)block[j*width+i]=1;
      }
    }
  }
  for(const t of towns){
    const r=t.size==='small'?20:26;
    rect(t.x,t.z,r,r);
  }
  for(const b of bridges)rect(b.x,b.z,4.15,b.length*.5+3,b.yaw);
  rect(-110,57,62,51);        // Priory and river town
  rect(-177,33,6.6,6);
  rect(-1,53,50,5);
  rect(-30,89,24,4);          // harbour
  rect(-9,89,6,10);
  rect(-135,-105,44,44);      // High Keep
  rect(310,145,11,11);        // watchtower
  rect(170,-23,10,10);        // mill
  rect(140,-14.05,11.8,.45,-.345); // dry stone wall by the barley field
  rect(129,-19.6,.45,1.8);
}

// Keep a separate spatial index of physical footprints. A squirrel or a
// drinking animal can take short, individually checked steps off the grid
// towards bark or the water's edge without opening that cell to A*.
function footprints(land,rocks,logs,region){
  const built=new Uint8Array(n);
  structures(built);
  for(let i=0;i<n;i++)if(built[i])region[i]=0;
  const bins=[],stride=160,bucket=v=>max(0,min(stride-1,floor((v+half)/16)));
  function disc(X,Z,r){
    const R=r+.38,span=R+s;
    const i0=max(0,ceil((X-span+half)/step)),i1=min(width-1,floor((X+span+half)/step));
    const j0=max(0,ceil((Z-span+half)/step)),j1=min(width-1,floor((Z+span+half)/step));
    for(let j=j0;j<=j1;j++){
      const dz=max(0,abs(j*step-half-Z)-s);
      for(let i=i0;i<=i1;i++){
        const dx=max(0,abs(i*step-half-X)-s);
        if(dx*dx+dz*dz<=R*R)region[i+width*j]=0;
      }
    }
    for(let j=bucket(Z-r);j<=bucket(Z+r);j++)for(let i=bucket(X-r);i<=bucket(X+r);i++){
      (bins[j*stride+i]??=[]).push(X,Z,r);
    }
  }
  for(const t of land.trees||[])disc(t.x,t.z,trunk(t));
  for(const b of rocks)disc(b.x,b.z,b.r);
  for(const [X,Z,a,l,r] of logs){
    const count=ceil(l/r);
    for(let i=0;i<=count;i++)disc(X+Math.cos(a)*l*i/count,Z+Math.sin(a)*l*i/count,r);
  }
  function open(X,Z,r=.25){
    const at=land.heightAt,id=cell(X,Z);
    if(id<0||built[id]||!(r>=0)||abs(X)+r>half||abs(Z)+r>half)return false;
    const h=at(X,Z);
    const level=land.pondLevelAt?.(X,Z)||0;
    if(!(h>level+dry))return false;
    const arm=max(.035,r);
    for(let i=0;i<8;i++){
      const u=X+arm*Math.cos(i*Math.PI*.25),v=Z+arm*Math.sin(i*Math.PI*.25),y=at(u,v);
      if(!(y>(land.pondLevelAt?.(u,v)||0)+dry)||abs(h-y)>arm*grade||built[cell(u,v)])return false;
    }
    for(let j=bucket(Z-r);j<=bucket(Z+r);j++)for(let i=bucket(X-r);i<=bucket(X+r);i++){
      const list=bins[j*stride+i];
      if(list)for(let k=0;k<list.length;k+=3){
        if((X-list[k])**2+(Z-list[k+1])**2<(r+list[k+2])**2)return false;
      }
    }
    return true;
  }
  return open;
}

// Four-way flood fill gives the same regions as our eight-way moves:
// diagonals are legal only if both adjacent cardinal cells are open.
function label(region,queue){
  const size=[0],sides=[1,-1,width,-width];
  for(let i=0;i<n;i++){
    if(region[i]!==1)continue;
    const marker=size.length+1;
    queue[0]=i;region[i]=marker;
    let count=1;
    for(let k=0;k<count;k++){
      const id=queue[k];
      for(let j=0;j<4;j++){
        const next=id+sides[j];
        if(region[next]===1){region[next]=marker;queue[count++]=next;}
      }
    }
    size.push(count);
  }
  for(let i=0;i<n;i++)if(region[i])region[i]--;
  return size;
}

export function buildNavigation(land,obstacles=[],logs=[]){
  const region=new Uint32Array(n),height=new Float32Array(n);
  terrainCells(land,region,height);
  const open=footprints(land,obstacles,logs,region);
  // Reuse the flood queue for shortest-path costs, in millimetres.
  const distance=new Uint32Array(n),size=label(region,distance);
  // Recheck just the terrain cells touched by an upland water basin.
  // Never open a cell previously excluded by a tree, building or boulder.
  function floodPonds(touched){
    const at=land.heightAt;
    for(const id of touched){
      const X=x(id),Z=z(id);
      const level=max(land.pondLevelAt(X,Z),land.pondLevelAt(X-s,Z),
        land.pondLevelAt(X,Z-s),land.pondLevelAt(X-s,Z-s))+dry;
      const h=height[id]=at(X,Z);
      if(!region[id])continue;
      const l=at(X-s,Z),r=at(X+s,Z),u=at(X,Z-s),d=at(X,Z+s);
      const ul=at(X-s,Z-s),ur=at(X+s,Z-s),dl=at(X-s,Z+s),dr=at(X+s,Z+s);
      if(min(h,l,r,u,d,ul,ur,dl,dr)<=level||
         !(pass(ul,u,l,h)&&pass(u,ur,h,r)&&pass(l,h,dl,d)&&pass(h,r,d,dr)))region[id]=0;
    }
    for(let i=0;i<n;i++)if(region[i])region[i]=1;
    const next=label(region,distance);
    size.length=next.length;
    for(let i=0;i<next.length;i++)size[i]=next[i];
  }
  const y=id=>height[id];
  const walkable=(X,Z)=>!!region[cell(X,Z)];
  function nearest(X,Z,r=step,requiredRegion=0){
    if(!(r>=0)||!Number.isFinite(X+Z))return -1;
    const here=cell(X,Z);
    if(region[here]&&(!requiredRegion||region[here]===requiredRegion)){
      return (x(here)-X)**2+(z(here)-Z)**2<=r*r?here:-1;
    }
    const i0=max(0,ceil((X-r+half)/step)),i1=min(width-1,floor((X+r+half)/step));
    const j0=max(0,ceil((Z-r+half)/step)),j1=min(width-1,floor((Z+r+half)/step));
    let best=r*r,found=-1;
    for(let j=j0;j<=j1;j++){
      const dz=j*step-half-Z;
      if(dz*dz>best)continue;
      for(let i=i0;i<=i1;i++){
        const id=j*width+i;
        if(!region[id]||(requiredRegion&&region[id]!==requiredRegion))continue;
        const d=dz*dz+(i*step-half-X)**2;
        if(d<=best){found=id;best=d;}
      }
    }
    return found;
  }

  // Supercover traversal tests every crossed cell. On exact corner hits,
  // include both side cells, as for diagonal expansion in the A* search.
  function clearLine(X,Z,U,V){
    const a=cell(X,Z),b=cell(U,V);
    if(!region[a]||region[a]!==region[b])return false;
    if(a===b)return true;
    const dx=abs(U-X),dz=abs(V-Z),sx=U>X?1:-1,sz=V>Z?width:-width;
    let tx=(s+(x(a)-X)*sx)*dz,tz=(s+(z(a)-Z)*Math.sign(sz))*dx;
    const incX=step*dz,incZ=step*dx;
    let id=a;
    const col=b%width,row=floor(b/width);
    while(id!==b){
      if(id%width===col){id+=sz;}
      else if(floor(id/width)===row){id+=sx;}
      else if(abs(tx-tz)<1e-8){
        if(!region[id+sx]||!region[id+sz])return false;
        id+=sx+sz;tx+=incX;tz+=incZ;
      }else if(tx<tz){id+=sx;tx+=incX;}
      else {id+=sz;tz+=incZ;}
      if(!region[id])return false;
    }
    return true;
  }
  function clear(a,b){
    return !!region[a]&&region[a]===region[b]&&clearLine(x(a),z(a),x(b),z(b));
  }

  // Reusable binary min-heap. A better relaxation pushes a fresh entry.
  // The consistent octile heuristic guarantees the first pop is optimal,
  // so stale copies are discarded by the closed stamp in constant time.
  let heap=new Uint32Array(512),priority=new Uint32Array(512),count=0;
  function push(id,f){
    if(count===heap.length){
      const ids=new Uint32Array(count*2),p=new Uint32Array(count*2);
      ids.set(heap);p.set(priority);heap=ids;priority=p;
    }
    let child=count++;
    while(child){
      const up=(child-1)>>1;
      if(priority[up]<=f)break;
      heap[child]=heap[up];priority[child]=priority[up];child=up;
    }
    heap[child]=id;priority[child]=f;
  }
  function pop(){
    const first=heap[0],id=heap[--count],f=priority[count];
    let i=0;
    while(2*i+1<count){
      let k=2*i+1;
      if(k+1<count&&priority[k+1]<priority[k])k++;
      if(priority[k]>=f)break;
      heap[i]=heap[k];priority[i]=priority[k];i=k;
    }
    heap[i]=id;priority[i]=f;
    return first;
  }
  const stamps=new Int16Array(n),parent=new Uint8Array(n);
  const east=[1,-1,0,0,1,-1,1,-1],south=[0,0,width,-width,width,width,-width,-width];
  const offsets=east.map((v,i)=>v+south[i]);
  let epoch=0;
  function path(a,b,smooth){
    const result=[b];
    while(b!==a){
      b-=offsets[parent[b]];
      result.push(b);
    }
    result.reverse();
    if(!smooth)return result;
    let last=0;
    for(let i=2;i<result.length;i++){
      if(!clear(result[last],result[i]))result[++last]=result[i-1];
    }
    result[++last]=result[result.length-1];
    result.length=last+1;
    return result;
  }

  // maxExpanded caps CPU work, never returns an unsafe straight-line
  // fallback. Call with smooth=false to inspect the underlying grid route.
  function route(a,b,maxExpanded=8192,smooth=true){
    if(!region[a]||region[a]!==region[b])return [];
    if(a===b)return [a];
    if(smooth&&clear(a,b))return [a,b];
    if(++epoch===32768){stamps.fill(0);epoch=1;}
    const col=b%width,row=floor(b/width);
    count=0;push(a,0);
    distance[a]=0;stamps[a]=epoch;
    while(count){
      const id=pop();
      if(stamps[id]===-epoch)continue;
      if(id===b)return path(a,b,smooth);
      if(--maxExpanded<0)break;
      stamps[id]=-epoch;
      for(let k=0;k<8;k++){
        const next=id+offsets[k];
        if(!region[next]||stamps[next]===-epoch)continue;
        if(k>=4&&(!region[id+east[k]]||!region[id+south[k]]))continue;
        const g=distance[id]+(k<4?cardinal:diagonal)+round(500*abs(height[next]-height[id]));
        if(stamps[next]===epoch&&distance[next]<=g)continue;
        distance[next]=g;stamps[next]=epoch;parent[next]=k;
        const dx=abs(next%width-col),dz=abs(floor(next/width)-row);
        push(next,g+max(dx,dz)*cardinal+min(dx,dz)*(diagonal-cardinal));
      }
    }
    return [];
  }
  return {width,step,region,size,x,y,z,cell,nearest,route,clear,clearLine,walkable,open,trunk,floodPonds};
}
