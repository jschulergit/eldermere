// Survey open grazing land once, independently of animal streaming. Search
// centres on a five-metre lattice, then place grazing spots at full nav detail.
export function pastures(land,nav,ecology,habitat){
  const {region,size,width,step,x,z,y}=nav;
  const dot=id=>({id,x:x(id),z:z(id),y:y(id)});
  const d2=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2;
  const environment={};
  // Independent of woodland generation order and the viewer's travel path.
  function noise(id){
    let a=Math.imul(id^0x1b86535b,0x85ebca6b);
    a=Math.imul(a^(a>>>16),0xc2b2ae35);
    return ((a^(a>>>16))>>>0)/4294967296;
  }
  function suitability(id){
    if(!region[id]||size[region[id]]<200||y(id)<3||y(id)>110)return 0;
    const u=x(id),v=z(id);
    if(land.trailAt(u,v)>.045)return 0;
    const grass=land.surfaceAt?.(u,v).grass??1;
    if(grass<.42)return 0;
    // The wheat and barley plots on both sides of the mill are arable land.
    if(u>114&&u<306&&v> -139&&v<31)return 0;
    const {sun,slope}=ecology.sample(u,v,environment);
    if(sun<.48||slope>.375)return 0;
    return 1+2*Number(sun>.67)+Number(grass>.82)+Number(slope<.26)+Number(slope<.16);
  }
  const candidates=[],quality=new Uint8Array(region.length);
  for(let row=8;row<width-8;row+=2)for(let col=8;col<width-8;col+=2){
    const id=row*width+col;
    if(!region[id])continue;
    const value=quality[id]=suitability(id);
    if(value>=4)candidates.push(id);
  }
  const offsets=[];
  for(let j=-6;j<=6;j+=2)for(let i=-6;i<=6;i+=2)if(i*i+j*j<=40)offsets.push(j*width+i);
  // Prefer broad clearings over small isolated grass patches. Tiny seeded
  // tie-breakers prevent systematic preference for north-facing edges.
  const ranked=[];
  for(const id of candidates){
    let score=0;
    for(const offset of offsets)score+=quality[id+offset];
    if(score>=38)ranked.push({id,score:score+quality[id]+noise(id)});
  }
  ranked.sort((a,b)=>b.score-a.score);

  const fields=[],foods=habitat.foods;
  const drinks=foods.filter(f=>f.kind==='spring');
  for(const b of habitat.banks||[])if(Math.abs(b.x)<270&&b.z> -570&&b.z<365)drinks.push(b);
  function source(home,grazing){
    let best=0.102,winner;
    for(let j=-18;j<=18;j+=2)for(let i=-18;i<=18;i+=2){
      const id=home.id+width*j+i,dist=i*i+j*j;
      if(dist<36||dist>324||!quality[id]||region[id]!==region[home.id])continue;
      const u=x(id),v=z(id);
      // Find a candidate for the basin survey before the banks are graded.
      let grade=0;
      for(let k=0;k<8;k++){
        const a=k*Math.PI*.25;
        grade=Math.max(grade,Math.abs(y(id)-land.heightAt(u+1.48*Math.cos(a),v+1.48*Math.sin(a)))/1.48);
        if(grade>=best)break;
      }
      if(grade>=best||!nav.clear(home.id,id))continue;
      const p=dot(id);
      if(grazing.some(g=>d2(g,p)<3**2)||foods.some(f=>d2(f,p)<5**2))continue;
      best=grade;winner=p;
    }
    if(!winner)return null;
    const pool={...winner,kind:'spring',seed:winner.id};
    drinks.push(pool);foods.push(pool);
    return pool;
  }
  for(const {id} of ranked){
    if(fields.length>=90)break;
    const home=dot(id),component=region[id];
    if(fields.some(r=>d2(home,r.home)<106**2)||habitat.ranges.some(r=>d2(home,r.home)<32**2))continue;
    const grazing=[],localSites=foods.filter(f=>d2(home,f)<32**2);
    // A spiral with some jitter yields an irregular, well-spaced herd.
    // Check the path from the centre so a gully cannot bisect the group.
    const phase=noise(id)*2*Math.PI;
    for(let i=0;i<75&&grazing.length<24;i++){
      const a=phase+2.39996323*i,r=1.6+.077*i+Math.sqrt(i)*.39;
      const next=id+Math.round(r*Math.sin(a))+width*Math.round(r*Math.cos(a));
      if(region[next]!==component||suitability(next)<2||!nav.clear(id,next))continue;
      const p=dot(next);
      if(grazing.some(g=>d2(p,g)<3.45**2)||localSites.some(f=>d2(p,f)<3**2))continue;
      grazing.push(p);
    }
    if(grazing.length<12)continue;
    // A nearby spring on the far side of a ravine may in practice be many
    // hundreds of metres away. Keep excursions within the local meadow.
    function reachable(list,limit){
      const sites=list.filter(p=>region[p.id]===component&&d2(home,p)<110**2)
        .sort((a,b)=>d2(a,home)-d2(b,home));
      const result=[];
      for(const p of sites){
        const path=nav.route(id,p.id,1400);
        if(!path.length)continue;
        let distance=0;
        for(let i=1;i<path.length;i++)distance+=Math.hypot(x(path[i])-x(path[i-1]),z(path[i])-z(path[i-1]));
        if(distance>138)continue;
        result.push(p);
        if(result.length===limit)break;
      }
      return result;
    }
    const water=reachable(drinks,3);
    if(!water.length||d2(water[0],home)>82**2){
      const pool=source(home,grazing);if(pool)water.unshift(pool);
    }
    if(!water.length)continue;
    const berries=reachable(foods.filter(p=>p.kind==='berries'),2);
    if(!berries.length&&grazing.length>12){
      const p=grazing.pop();
      const bush={...p,kind:'berries',seed:p.id};
      foods.push(bush);berries.push(bush);
    }
    fields.push({field:true,home,component,grazing,water,berries,nuts:[],trees:[],mud:null,den:null});
  }
  return fields;
}
