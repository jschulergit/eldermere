// Habitat survey. Every home has tree cover, a dry route to a real bank,
// and local food. Locations persist for the lifetime of the scene.
export const species={
  deer:    {name:'Red deer',    reach:1.13,body:.91,walk:1.56,run:9.6,space:1.36,color:'#ffc983'},
  fox:     {name:'Red fox',     reach:.64, body:.36,walk:1.64,run:7.2,space:.78,color:'#ff7653'},
  rabbit:  {name:'Wild rabbit', reach:.31, body:.21,walk:1.13,run:6.8,space:.39,color:'#fff5d9'},
  boar:    {name:'Wild boar',   reach:.88, body:.58,walk:1.14,run:7.6,space:1.09,color:'#dfadfa'},
  squirrel:{name:'Red squirrel',reach:.17, body:.13,walk:1.22,run:4.7,space:.23,color:'#85eac2'},
  goat:    {name:'Goat',        reach:.90, body:.62,walk:1.32,run:6.8,space:.95,color:'#a6d5ff'}
};
export const sq=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
export function generator(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
export function survey(land,nav,ecology){
  const {region,step,width,x,z,y,open}=nav,rand=generator(120158);
  const ground=land.heightAt,tau=Math.PI*2;
  const point=id=>({id,x:x(id),z:z(id),y:y(id)});
  const banks=[],woods=[],foods=[],ranges=[];
  // Find a shallow, unobstructed approach. The last short spur is walked
  // in both directions. Save the first crossing of the actual waterline.
  function shoreline(id){
    const p=point(id);
    let best=null;
    for(let i=0;i<12;i++){
      const dx=Math.cos(i*tau/12),dz=Math.sin(i*tau/12);
      if(ground(p.x+dx*5,p.z+dz*5)>.01)continue;
      let h=p.y;
      for(let j=1;j<=25;j++){
        const s=j*.2,u=p.x+dx*s,v=p.z+dz*s,H=ground(u,v);
        if(Math.abs(H-h)>.079||H>p.y+.065)break;
        if(H<=0){
          const d=s-.2+.2*h/(h-H);
          if(d<1.2||best&&best.d<d)break;
          best={...p,kind:'water',d,dx,dz,edgeX:p.x+d*dx,edgeZ:p.z+d*dz};
          break;
        }
        if(!open(u,v,Math.min(.39,Math.max(.014,H*2))))break;
        h=H;
      }
    }
    return best;
  }
  const occupied=new Set();
  for(let id=width+1;id<region.length-width-1;id++){
    if(!region[id]||nav.size[region[id]]<140||y(id)>1.48)continue;
    const key=Math.floor(x(id)/10)+Math.floor(z(id)/10)*256;
    if(occupied.has(key)||land.trailAt(x(id),z(id))>.13)continue;
    const bank=shoreline(id);
    if(bank){banks.push(bank);occupied.add(key);}
  }
  // Index trees from clear cells outside the trunk exclusion radius.
  for(const tree of land.trees){
    if(tree.h<6||tree.y<.4||tree.y>129)continue;
    const id=nav.nearest(tree.x,tree.z,4.7);
    if(id<0||nav.size[region[id]]<140||land.trailAt(x(id),z(id))>.12)continue;
    const p=point(id),d=Math.sqrt(sq(p,tree)),dx=(tree.x-p.x)/d,dz=(tree.z-p.z)/d;
    if(Math.abs(p.y-tree.y)>.34*d)continue;
    const end=d-nav.trunk(tree)-.04;
    let free=end>0;
    for(let j=.2;free&&j<end;j+=.23)free=open(p.x+dx*j,p.z+dz*j,.04);
    if(free)woods.push({...p,kind:'tree',tree,dx,dz,d:end});
  }
  // Subsample the woodland edges in a stable order. A tree cannot create a
  // territory on the opposite bank, however close the river looks on a map.
  for(let i=woods.length-1;i>0;i--){
    const k=(rand()*(i+1))|0;[woods[i],woods[k]]=[woods[k],woods[i]];
  }
  const used=new Set();
  // A catchment in a level patch of forest gives upland and coastal
  // populations fresh water without sending them to the open sea.
  function spring(home){
    let winner,flat=.105;
    for(let j=0;j<170;j++){
      const r=15+rand()*58,a=rand()*tau;
      const id=nav.nearest(home.x+r*Math.cos(a),home.z+r*Math.sin(a),4,region[home.id]);
      if(id<0||y(id)<1.8||used.has(id)||land.trailAt(x(id),z(id))>.06)continue;
      let steep=0;
      for(let i=0;i<8;i++)steep=Math.max(steep,Math.abs(y(id)-ground(x(id)+1.48*Math.cos(i*tau/8),z(id)+1.48*Math.sin(i*tau/8)))/1.48);
      if(steep<flat){winner=point(id);flat=steep;}
      if(flat<.036)break;
    }
    if(!winner)return;
    const pool={...winner,kind:'spring',seed:(rand()*1e8)|0};
    used.add(pool.id);foods.push(pool);return pool;
  }
  function patch(home,r0,r1,kind){
    let best,score=-1;
    for(let i=0;i<20;i++){
      const a=tau*rand(),r=r0+(r1-r0)*rand();
      const id=nav.nearest(home.x+r*Math.sin(a),home.z+r*Math.cos(a),5,region[home.id]);
      if(id<0||used.has(id)||y(id)<.32||land.trailAt(x(id),z(id))>.08)continue;
      const h=ecology.sample(x(id),z(id));
      const val=1-h.slope+.54*rand()+.32*(kind==='berries'?h.sun:kind==='wallow'?h.moisture:1-h.sun);
      if(val>score){score=val;best=point(id);}
    }
    if(!best)return null;
    used.add(best.id);
    const item={...best,kind,seed:(rand()*1e8)|0};
    foods.push(item);
    return item;
  }
  function territory(home,water){
    const component=region[home.id];
    const trees=[home];
    for(let k=0;k<woods.length&&trees.length<25;k++){
      const other=woods[k];
      if(other!==home&&region[other.id]===component&&sq(home,other)<60**2)trees.push(other);
    }
    if(trees.length<3)return;
    const berries=[patch(home,6,17,'berries'),patch(home,16,34,'berries'),patch(home,28,53,'berries')].filter(Boolean);
    if(!berries.length)return;
    const nuts=trees.slice(0,3).map(t=>patch(t,1,5,'nuts')).filter(Boolean);
    const den=patch(home,5,16,'burrow'),mud=patch(water[0],3,12,'wallow');
    ranges.push({home,component,water,trees,berries,nuts,den,mud});
  }
  for(const home of woods){
    if(ranges.length>=82)break;
    if(ranges.some(r=>sq(home,r.home)<137**2))continue;
    const component=region[home.id],first=point(home.id);
    const water=banks.filter(b=>region[b.id]===component&&sq(b,first)<305**2)
      .sort((a,b)=>sq(a,first)-sq(b,first)).slice(0,6);
    if(!water.length||!nav.route(home.id,water[0].id,10500).length)continue;
    territory(home,water);
  }
  // Keep representative bank-side ranges first for the wildlife shortcuts.
  ranges.sort((a,b)=>sq(a.home,a.water[0])-sq(b.home,b.water[0]));
  for(const r of ranges){
    const fresh=r.water.filter(p=>Math.abs(p.x)<270&&p.z>-570&&p.z<365);
    if(fresh.length)r.water=fresh;
    if(!fresh.length||sq(r.water[0],r.home)>115**2){
      const pool=spring(r.home);
      if(pool)r.water=fresh.length?[pool,...fresh]:[pool];
    }
  }
  // Higher woods with no nearby stream depend on a suitable local spring.
  const sampled=new Set();
  for(const home of woods){
    if(ranges.length>=95)break;
    const sector=Math.floor(home.x/56)+64*Math.floor(home.z/56);
    if(sampled.has(sector)||ranges.some(r=>sq(home,r.home)<157**2))continue;
    sampled.add(sector);
    const pool=spring(home);
    if(pool&&nav.route(home.id,pool.id).length)territory(home,[pool]);
  }
  return {ranges,foods,banks};
}
