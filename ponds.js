// Upland ponds share the terrain heightfield. Plan after the habitat survey
// so a new shore can avoid paths, tree trunks and individual feeding sites.
import {generator,sq} from './ranges.js';
const {min,max,abs,cos,sin,PI,hypot,round,ceil,floor}=Math;
const pitch=1.25,N=2049,tau=2*PI;
const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
const index=(x,z)=>round(x/pitch+1024)+N*round(z/pitch+1024);

// Bend the long axis along the contour. Unequal lobes, an indented bank and
// small scallops give each pond its own footprint and low, sloping shelf.
function profile(x,z,h,a,b,angle,phase){
  const c=cos(angle),s=sin(angle);
  function margin(dx,dz,testing=false){
    const u=(dx*c+dz*s)/a,v=(dz*c-dx*s)/b;
    const w=v-.29*sin(3.8*u+phase)-.24*u*u+.08;
    // During site tests, skip samples certainly outside the 1.9 m shoulder.
    // The maximum possible lip is 1.25. Keep a cushion for rounding.
    if(testing&&u*u+w*w>(1.251+1.901/b)**2)return Infinity;
    const t=Math.atan2(w,u);
    const lip=1+.13*cos(t*3+phase)+.077*sin(5*t-phase)+.043*cos(7*t+phase);
    return (hypot(u,w)-lip)*b;
  }
  return {x,z,h,a,b,margin,radius:ceil((a*1.35+3.2)/pitch)};
}
function siteFor(pool,nav,land,reserved,placed,roots){
  const rng=generator(pool.seed),phase=rng()*tau;
  const zone=nav.region[pool.id],angle0=rng()*tau;
  const length=5.2+1.68*rng(),width=length*(.49+.175*rng());
  let best=null,score=Infinity;
  for(let i=0;i<3600;i++){
    const theta=i*2.39996323+phase;
    const d=i===0?0:Math.sqrt((i-1)%220)*min(3.6,1.18+.365*floor(i/220));
    const x=round((pool.x+d*cos(theta))/pitch)*pitch,z=round((pool.z+d*sin(theta))/pitch)*pitch;
    const id=nav.cell(x,z);
    if(nav.region[id]!==zone||reserved.has(id)||land.trailAt(x,z)>.05)continue;
    const h=land.heightAt(x,z);
    if(h<2||placed.some(o=>(x-o.x)**2+(z-o.z)**2<22**2))continue;
    const gx=land.heightAt(x+3,z)-land.heightAt(x-3,z);
    const gz=land.heightAt(x,z+3)-land.heightAt(x,z-3);
    const slope=hypot(gx,gz)/6;
    if(slope>(i<440?.135:.21))continue;
    const scale=max(.55,1-.11*floor(i/220));
    const angle=slope>.019?Math.atan2(-gx,gz)+.6*(rng()-.5):angle0+i*.83;
    // high-low is nonnegative. Advance the angle RNG first so the next
    // candidate is identical even when this one cannot improve the score.
    if(.052*d+(1-scale)*3.8>=score)continue;
    const p=profile(x,z,h,length*scale,max(1.8,width*scale),angle,phase);
    // Reserve the shoulders as well as the water. Grass is allowed here,
    // but the terrain under roots, trails and grazing targets stays intact.
    let high=h,low=h,rootFloor=Infinity,ok=true;
    for(let j=-p.radius;j<=p.radius&&ok;j++)for(let k=-p.radius;k<=p.radius;k++){
      const dx=k*pitch,dz=j*pitch;
      const m=p.margin(dx,dz,true);
      if(m>1.9)continue;
      const X=x+dx,Z=z+dz,cell=nav.cell(X,Z);
      if(land.trailAt(X,Z)>.055||reserved.has(cell)&&m<.85){ok=false;break;}
      if(nav.region[cell]!==zone&&m<1.1&&!nav.open(X,Z,.99-m*.19)){ok=false;break;}
      if(m<=.6&&[-.1,.1].some(u=>[-.1,.1].some(v=>reserved.has(nav.cell(X+u,Z+v))))){ok=false;break;}
      const H=land.heightAt(X,Z);
      if(roots.has(index(X,Z))){
        if(m<=0){ok=false;break;}
        rootFloor=min(rootFloor,H);
      }
      low=min(low,H);high=max(high,H);
      if(high-low>(i>1700?2.8:i>900?2.05:1.48)){ok=false;break;}
    }
    if(!ok)continue;
    const cost=(high-low)+.052*d+(1-scale)*3.8;
    if(cost<score){
      const level=(floor(min(rootFloor-.07,max(low-.1,h-.52))*128)+.5)/128;
      best={...p,level,seed:pool.seed};
      score=cost;
      if(cost<.52||i>140)break;
    }
  }
  return best;
}
function dig(p,land,touched,nav,waterByQuad,roots){
  const {x,z,level,radius,margin,b}=p,heights=land.h;
  const center=index(x,z);
  const depth=min(1.37,b*.36);
  p.cells=[];
  const H=k=>heights[k]/128-64;
  for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++){
    const d=margin(i*pitch,j*pitch);
    if(d>=1.9&&![[1,0],[-1,0],[0,-1],[0,1],[1,-1],[-1,1]].some(([u,v])=>margin((i+u)*pitch,(j+v)*pitch)<=0))continue;
    const k=center+i+j*N,original=H(k);
    if(d>0&&original>level+.04&&roots.has(k))continue;
    // A gentle wading shelf gives way to a darker bowl in the middle.
    const under=max(0,-d/b);
    const bed=d<=0?level-depth*(.5*min(1,under)+.5*smooth(under)):
      level+.105*d;
    const X=x+i*pitch,Z=z+j*pitch;
    const height=bed+(max(original,level+.115)-bed)*smooth(d/1.9);
    heights[k]=round((height+64)*128);
    const Y=H(k);
    if(land.heightMap)land.heightMap.image.data[k]=Y;
    land.pondMask[k]=round(255*(1-smooth((d+.05)/1.41)));
    if(land.cover)land.cover.image.data[k*4]*=smooth((d-.58)/.94);
    if(Y<level)for(const q of [k,k-1,k-N,k-1-N]){
      if(!waterByQuad.has(q))p.cells.push(q);
      waterByQuad.set(q,level);
    }
    for(const dx of [-.1,.1])for(const dz of [-.1,.1])touched.add(nav.cell(X+dx,Z+dz));
  }
  p.edge=[];
  for(let i=0;i<96;i++){
    const dx=cos(i*tau/96),dz=sin(i*tau/96);
    let lo=0,hi=.25;
    while(hi<radius*pitch&&land.heightAt(x+dx*hi,z+dz*hi)<level){lo=hi;hi+=.25;}
    for(let j=0;j<15;j++){
      const t=(lo+hi)*.5;
      if(land.heightAt(x+dx*t,z+dz*t)<level)lo=t;else hi=t;
    }
    p.edge.push({x:x+dx*hi,z:z+dz*hi});
  }
}
function approaches(pond,nav,land,zone,reserved){
  const {edge,level}=pond,drinks=[];
  for(let i=0;i<96&&drinks.length<4;i++){
    const {x:edgeX,z:edgeZ}=edge[(i*37)%96];
    if(drinks.some(p=>hypot(p.edgeX-edgeX,p.edgeZ-edgeZ)<3.6))continue;
    const u=edgeX-pond.x,v=edgeZ-pond.z,len=hypot(u,v);
    for(let k=1.5;k<=6;k+=.75){
      const id=nav.nearest(edgeX+u*k/len,edgeZ+v*k/len,2.6,zone);
      if(id<0||reserved.has(id)||drinks.some(p=>p.id===id))continue;
      const x=nav.x(id),z=nav.z(id),y=nav.y(id);
      const d=hypot(edgeX-x,edgeZ-z),dx=(edgeX-x)/d,dz=(edgeZ-z)/d;
      if(d<1.55||d>6.5||y<level||y-level>d*.35)continue;
      let dry=true,prev=level;
      for(let j=.19;j<d;j+=.105){
        const X=edgeX-dx*j,Z=edgeZ-dz*j,H=land.heightAt(X,Z);
        if(H<=level+.012||H-prev>.066||prev-H>.043||!nav.open(X,Z,min(.33,j*.32))){
          dry=false;break;
        }
        prev=H;
      }
      for(let f=.23;dry&&f<d;f+=.035)dry=nav.open(edgeX-dx*f,edgeZ-dz*f,.016);
      if(dry){drinks.push({kind:'water',id,x,z,y,dx,dz,d,edgeX,edgeZ,level});break;}
    }
  }
  return drinks;
}
export function carvePonds(land,nav,habitat){
  const ranges=[...habitat.ranges,...habitat.fields],reserved=new Set();
  const springs=habitat.foods.filter(p=>p.kind==='spring');
  const ponds=land.ponds=[],bySpring=new Map(),waterByQuad=new Map(),touched=new Set();
  land.pondMask=new Uint8Array(N*N);
  const quad=(x,z)=>floor(x/pitch+1024)+N*floor(z/pitch+1024);
  land.pondLevelAt=(x,z)=>waterByQuad.get(quad(x,z))||0;
  // Leave the supports of nearby trees intact when smoothing out dry banks.
  const roots=new Set();
  for(const t of land.trees){
    const k=quad(t.x,t.z);
    roots.add(k);roots.add(k+1);roots.add(k+N);roots.add(k+1+N);
  }
  for(const p of habitat.foods)if(p.kind!=='spring')reserved.add(p.id);
  for(const r of ranges){
    reserved.add(r.home.id);
    for(const p of [...r.trees,...(r.grazing||[]),...r.water])if(p.kind!=='spring')reserved.add(p.id);
  }
  for(const source of springs){
    const p=siteFor(source,nav,land,reserved,ponds,roots);
    if(!p)continue;
    dig(p,land,touched,nav,waterByQuad,roots);
    bySpring.set(source,p);
    ponds.push(p);
  }
  if(land.heightMap)land.heightMap.needsUpdate=true;
  if(land.cover)land.cover.needsUpdate=true;
  nav.floodPonds(touched);
  for(const r of ranges)r.component=nav.region[r.home.id];
  for(const [source,p] of bySpring){
    const owner=ranges.find(r=>r.water.includes(source));
    p.drinks=approaches(p,nav,land,owner?.component,reserved);
  }
  for(const r of ranges){
    const reachable=p=>nav.region[p.id]===r.component&&nav.route(r.home.id,p.id,11500).length;
    const drinks=r.water.flatMap(w=>w.kind==='spring'?bySpring.get(w)?.drinks||[]:[w]).filter(reachable);
    if(!drinks.length){
      const other=[...habitat.banks,...ponds.flatMap(p=>p.drinks)];
      other.sort((a,b)=>sq(r.home,a)-sq(r.home,b));
      for(const p of other){
        if(reachable(p))drinks.push(p);
        if(drinks.length===3)break;
      }
    }
    r.water=drinks;
  }
  habitat.foods=habitat.foods.filter(f=>f.kind!=='spring');
  return ponds;
}
