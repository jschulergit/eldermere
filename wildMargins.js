import {sq,generator} from './ranges.js';

// The principal grazing grounds and woodland ranges are laid out before
// grading ponds. Once all banks are final, look for smaller habitats in
// the gaps. Never excavate new springs or assume a straight route to water.
export function marginFamilies(nav,land,ecology,survey,groups,group){
  const {x,z,y,region}=nav;
  const rand=generator(719814),site={};
  const point=id=>({x:x(id),z:z(id),y:y(id),id});
  const covers=(kind,p,span)=>groups.some(g=>(!kind||g.type===kind)&&sq(g.range.home,p)<span*span);
  const free=p=>land.trailAt(p.x,p.z)<.05&&p.y>1.3&&p.y<115&&
    !(p.x>114&&p.x<306&&p.z> -139&&p.z<31);
  const grass=p=>land.surfaceAt?.(p.x,p.z)?.grass??1;
  const relatives=(list,p,d)=>list.filter(b=>sq(p,b)<d*d&&region[b.id]===region[p.id])
    .sort((a,b)=>sq(a,p)-sq(b,p));
  const sources=[...new Set([...survey.ranges,...(survey.fields||[])].flatMap(r=>r.water))];
  const resources=survey.foods.filter(b=>b.kind==='berries');
  const woods=survey.ranges.flatMap(r=>r.trees);
  const acorns=survey.foods.filter(b=>b.kind==='nuts');
  const wallows=survey.foods.filter(b=>b.kind==='wallow');
  const dens=survey.foods.filter(b=>b.kind==='burrow');
  const familySize={squirrel:2,fox:1,rabbit:3,deer:4,boar:3,goat:5};
  const spacing={squirrel:88,fox:150,rabbit:95,deer:88,boar:136,goat:155};

  for(const core of survey.ranges){
    if(!core.water.length||!core.component)continue;
    const sites=[];
    // Deterministic golden-angle samples find both sheltered and open
    // ground. A high shelf near a forest can support a browsing group
    // even where no broad, flat pasture was large enough for a herd.
    const phase=6.283185*rand();
    for(let j=0;j<44;j++){
      const theta=phase+j*2.399963,r=46+rand()*52;
      const id=nav.nearest(core.home.x+Math.sin(theta)*r,core.home.z+Math.cos(theta)*r,4,core.component);
      if(id<0)continue;
      const home=point(id);
      if(!free(home)||covers(null,home,40)||sq(home,{x:-197.5,z:812.5})<58**2)continue;
      const {sun,moisture,slope}=ecology.sample(home.x,home.z,site);
      if(slope>.41)continue;
      const turf=grass(home);
      const water=relatives(sources,home,99);
      if(!water.length)continue;
      const space=1-Math.sqrt(sq(home,water[0]))/100;
      function offer(kind,score){
        if(!covers(kind,home,spacing[kind]))sites.push({home,water,kind,score:score+.25*space+.14*rand()});
      }
      if(sun>.49&&turf>.55&&home.y>31)offer('goat',sun+.8*slope+.003*home.y);
      if(sun>.50&&turf>.58&&slope<.26)offer('deer',sun+.36*turf);
      if(moisture>.48&&sun<.47)offer('boar',moisture+.38*(1-sun));
      if(sun<.48&&woods.some(b=>sq(home,b)<19**2))offer('squirrel',1.06-.45*sun);
      if(turf>.5&&sun>.39&&slope<.3)offer('rabbit',.56+.39*turf+.15*sun);
      if(covers('rabbit',home,95)&&sun<.59)offer('fox',.64+.22*(1-sun));
    }
    sites.sort((a,b)=>b.score-a.score);
    for(const {kind,home,water} of sites.slice(0,10)){
      const reachable=p=>nav.route(home.id,p.id,2800).length>0;
      const drinks=water.slice(0,5).filter(reachable).slice(0,3);
      if(!drinks.length)continue;
      const berries=relatives(resources,home,103).slice(0,3).filter(reachable);
      const nuts=relatives(acorns,home,65).slice(0,2).filter(reachable);
      const trees=relatives(woods,home,50).slice(0,6).filter(reachable);
      if(kind==='squirrel'?(!nuts.length||!trees.length):!berries.length)continue;
      const field=kind==='goat'||kind==='deer',size=familySize[kind];
      const grazing=[home];
      for(let j=0;j<56&&grazing.length<(field?size+6:size);j++){
        const theta=phase+j*2.399963,r=3.3+rand()*(field?11:6);
        const id=nav.nearest(home.x+Math.sin(theta)*r,home.z+Math.cos(theta)*r,3,core.component);
        if(id<0||!nav.clear(home.id,id))continue;
        const p=point(id);
        if(!free(p)||(field&&grass(p)<.44)||grazing.some(b=>sq(b,p)<9))continue;
        grazing.push(p);
      }
      if(grazing.length<(field?size+3:size))continue;
      const den=kind==='rabbit'?relatives(dens,home,48).find(reachable):null;
      const mud=kind==='boar'?relatives(wallows,home,74).find(reachable):null;
      group({margin:true,home,component:core.component,water:drinks,field,grazing,trees,berries,nuts,den,mud},kind,size,home);
      break;
    }
  }
}
