// Run with node --test wildlife.test.mjs. No renderer or GPU required.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildNavigation} from './navigation.js';
import {survey,species} from './ranges.js';
import {pastures} from './pastures.js';
import {boundsDistance2,populationGrid,enterDistance,leaveDistance} from './populationGrid.js';
import {approaches,viewerContact,eyeHeight} from './personalSpace.js';
import {carvePonds} from './ponds.js';
import {createLife} from './animalLife.js';

// A tree-lined valley north of the river towns with one detached island,
// a rock in the middle of a glade, and a narrow submerged channel.
const land={
  heightAt(x,z){
    if(x>490&&x<555&&z>400&&z<470)return 3;
    const edge=Math.min(x+540,465-x,z-350,975-z);
    const cut=Math.max(Math.abs(x-100)-6,z-775);
    return Math.min(6,.24*edge,.28*cut);
  },
  trees:[],trailAt:()=>0
};
for(let x=-500;x<440;x+=29)for(let z=373;z<958;z+=23){
  if(land.heightAt(x,z)>2)land.trees.push({x,z,y:land.heightAt(x,z),h:13,type:'oak'});
}
const grid=buildNavigation(land,[{x:0,z:430,r:5}]);
const ecology={sample:()=>({sun:.79,moisture:.52,slope:.06,water:0,altitude:.2})};
const habitat=survey(land,grid,ecology);
habitat.fields=pastures(land,grid,ecology,habitat);

test('A* respects obstacles, unreachable components and the search budget',()=>{
  const start=grid.nearest(-20,430,4),end=grid.nearest(20,430,4);
  assert.ok(!grid.clear(start,end));
  const path=grid.route(start,end);
  assert.ok(path.length>=3);
  assert.equal(path[0],start);assert.equal(path.at(-1),end);
  for(let i=1;i<path.length;i++)assert.ok(grid.clear(path[i-1],path[i]));
  assert.deepEqual(grid.route(start,grid.cell(0,430)),[]);
  assert.deepEqual(grid.route(start,grid.cell(520,430)),[]);
  assert.deepEqual(grid.route(start,end,0),[]);
  assert.deepEqual(grid.route(start,start),[start]);
  assert.ok(!grid.walkable(100,500));
});

test('Small groups at forest edges keep dry routes to water and food without displacing the original herds',()=>{
  const sample=createLife(grid,land,habitat,ecology);
  const baseline=createLife(grid,land,habitat);
  assert.equal(sample.samples.stags.id,baseline.samples.stags.id);
  assert.deepEqual(sample.records.slice(0,baseline.records.length).map(a=>[a.species,a.x,a.z,a.seed]),
    baseline.records.map(a=>[a.species,a.x,a.z,a.seed]));
  const families=sample.groups.filter(g=>g.range.margin);
  assert.ok(families.length>0);
  for(const family of families){
    const r=family.range;
    assert.ok(r.water.length&&r.berries.length);
    assert.ok(r.grazing.length>=family.roster.length);
    for(const point of [...r.water,...r.berries,...r.grazing]){
      assert.equal(grid.region[point.id],r.component);
      assert.ok(grid.route(r.home.id,point.id).length);
    }
    sample.update(0,r.home,12);
    assert.ok(family.roster.every(a=>a.live));
  }
  sample.update(0,{x:0,y:1700,z:0},12);
  assert.equal(sample.animals.length,0);
});

test('Ponds cut the terrain, close the wet A* cells and retain dry, reachable shores',()=>{
  const n=2049,h=new Uint16Array(n*n).fill(128*(64+8));
  const meadow={h,trees:[],trailAt:()=>0,heightAt(x,z){
    const u=x*.8+1024,v=z*.8+1024,i=Math.floor(u),j=Math.floor(v);
    const k=i+j*n,s=u-i,t=v-j;
    return (s+t<1?(1-s-t)*h[k]+s*h[k+1]+t*h[k+n]:
      (s+t-1)*h[k+1+n]+(1-s)*h[k+n]+(1-t)*h[k+1])/128-64;
  }};
  const nav=buildNavigation(meadow);
  const spring={kind:'spring',id:nav.cell(640,640),x:640,z:640,seed:831};
  const home={id:nav.cell(605,645),x:605,z:645};
  const field={home,trees:[],water:[spring],grazing:[]};
  const habitat={ranges:[],fields:[field],foods:[spring],banks:[]};
  const [p]=carvePonds(meadow,nav,habitat);
  assert.ok(p.level<8&&meadow.heightAt(p.x,p.z)<p.level-.3);
  assert.ok(!nav.open(p.x,p.z)&&!nav.walkable(p.x,p.z));
  assert.ok(!nav.clear(nav.cell(p.x-20,p.z),nav.cell(p.x+20,p.z)));
  assert.ok(nav.route(nav.cell(p.x-20,p.z),nav.cell(p.x+20,p.z)).length);
  const r=p.edge.map(q=>Math.hypot(q.x-p.x,q.z-p.z));
  assert.ok(Math.max(...r)>Math.min(...r)*1.5);
  for(const q of p.edge)assert.ok(Math.abs(meadow.heightAt(q.x,q.z)-p.level)<.001);
  assert.ok(field.water.length);
  for(const d of field.water){
    assert.equal(d.kind,'water');
    assert.ok(nav.route(home.id,d.id).length);
    assert.ok(Math.abs(meadow.heightAt(d.edgeX,d.edgeZ)-p.level)<.001);
    for(let f=.23;f<d.d;f+=.05){
      const x=d.edgeX-f*d.dx,z=d.edgeZ-f*d.dz;
      assert.ok(meadow.heightAt(x,z)>p.level&&nav.open(x,z,.016));
    }
  }
});

test('Both streaming thresholds use the closest edge or corner, including altitude',()=>{
  const r={x:1,z:1};
  const g=populationGrid({heightAt:()=>0},[r],()=>({}),()=>{});
  const t=r.tile;
  const edge=d=>({x:t.x1+d,z:t.z0+1,y:0});
  const corner=d=>({x:t.x1+d*.6,z:t.z1+d*.8,y:0});
  const high=d=>({x:1,z:1,y:t.high+d});
  assert.equal(boundsDistance2({x:79,z:79,y:0},t),0);
  for(const position of [edge,corner,high]){
    g.refresh(position(enterDistance+.5));assert.equal(g.animals.length,0);
    g.refresh(position(enterDistance-.5));assert.equal(g.animals.length,1);
    const active=r.live;
    for(let i=0;i<30;i++){
      g.refresh(position(i%2?enterDistance-1:leaveDistance-.5));
      assert.equal(r.live,active);
    }
    g.refresh(position(leaveDistance+.5));assert.equal(g.animals.length,0);
    g.refresh(position(leaveDistance-1));assert.equal(g.animals.length,0);
  }
});

test('One oriented box follows size, posture and the flight segment',()=>{
  const a={species:'deer',x:0,y:5,z:0,yaw:0,scale:1,state:'idle',climb:0};
  const side={x:.3,y:6,z:0};
  assert.equal(viewerContact(a,side),null);
  assert.ok(viewerContact(a,{...side,x:.22}));
  a.scale=.61;
  assert.equal(viewerContact(a,{...side,x:.22}),null);
  a.yaw=Math.PI/2;
  assert.ok(viewerContact(a,side));
  const high={x:0,y:5+eyeHeight+.9,z:0};
  assert.ok(viewerContact(a,high));
  a.state='rest';
  assert.equal(viewerContact(a,high),null);
  assert.equal(viewerContact(a,{x:0,y:4,z:0}),null);
  const start={x:-6,y:6,z:0},end={x:6,y:6,z:0};
  assert.equal(viewerContact(a,end),null,'jumping over an animal is not a flight segment');
  const hit=viewerContact(a,end,start);
  assert.ok(hit.x>0&&hit.x<1&&hit.z===0);
  assert.equal(viewerContact(a,{...end,z:.3},{...start,z:.3}),null);
  assert.equal(viewerContact(a,{...end,y:10},{...start,y:10}),null);
});

test('Only body contact starts a short retreat, including small mammals',()=>{
  for(const key of Object.keys(species)){
    const life=createLife(grid,land,habitat);
    const r=life.samples[key];
    assert.ok(r,key);
    const eye={x:r.x+.48*Math.cos(r.yaw),y:r.y+eyeHeight,z:r.z-.48*Math.sin(r.yaw)};
    life.update(0,eye,12);assert.equal(life.time,0);
    const a=r.live;
    life.update(.05,eye,12);
    assert.ok(!a.retreat,key+' ignores a close pass');
    eye.x=a.x+.02;eye.z=a.z;eye.y=a.y+eyeHeight;
    const distance=()=>Math.hypot(a.x-eye.x,a.z-eye.z);
    let d=distance();
    for(let i=0;i<40;i++){
      life.update(.05,eye,12);
      if(!i)assert.equal(a.state,'flee',key);
      assert.ok(distance()+1e-6>=d,key+' must not walk closer');
      d=distance();
    }
    assert.ok(d>=2.44&&d<=3.18,key+' stops at about ten feet');
    assert.notEqual(a.state,'flee');
  }
});

test('Observation protects the subject and requires contact with another animal',()=>{
  const life=createLife(grid,land,habitat);
  const stag=life.visit(life.samples.stags);
  const other=stag.group.members.find(a=>a!==stag);
  assert.ok(other);
  const eye=a=>({x:a.x+.02,y:a.y+eyeHeight,z:a.z});
  Object.assign(stag,{state:'rest',duration:32,elapsed:0,food:null});
  life.update(.05,eye(stag),16,stag,true);
  assert.equal(stag.state,'rest');
  assert.ok(!stag.retreat);
  const camera=eye(other);
  life.update(.05,{...camera,x:other.x+.55*Math.cos(other.yaw),z:other.z-.55*Math.sin(other.yaw)},16,stag,true);
  assert.ok(!other.retreat);
  life.update(.05,camera,16,stag,true);
  assert.ok(other.retreat);
  for(let i=0;i<50;i++)life.update(.05,camera,16,stag,true);
  assert.ok(Math.hypot(camera.x-other.x,camera.z-other.z)>=2.44);
  assert.equal(stag.state,'rest');
});

test('Every route is checked for inward movement, including paths past the viewer',()=>{
  const a={x:4,y:0,z:0,spec:species.deer},eye={x:0,y:1,z:0};
  assert.ok(approaches(a,[{x:-12,z:0}],eye));
  assert.ok(approaches(a,[{x:6,z:0},{x:1,z:2}],eye));
  assert.ok(!approaches(a,[{x:4,z:4},{x:10,z:5}],eye));
  assert.ok(!approaches(a,[{x:-12,z:0}],{...eye,y:80}));
});

test('Inactive areas sleep and animals return without duplicate identities',()=>{
  const life=createLife(grid,land,habitat),r=life.samples.goat;
  assert.equal(life.animals.length,0);
  const a=life.visit(r);
  assert.ok(a.group.members.length>=12);
  const p={x:a.x,y:a.y+10,z:a.z};
  for(let i=0;i<80;i++)life.update(.05,p,12);
  const at=[a.x,a.z];
  life.update(.05,{...p,y:1600},12);assert.equal(life.animals.length,0);
  assert.ok(!r.live);
  assert.ok(life.groups.every(g=>g.members.length===0));
  life.update(0,p,12);
  assert.deepEqual([r.live.x,r.live.z],at);
  assert.equal(new Set(life.animals.map(b=>b.id)).size,life.animals.length);
});

test('Loaded areas support drinking, grazing, chases and climbs without crossing water',()=>{
  const life=createLife(grid,land,habitat),states=new Set();
  for(const focus of [life.samples.deer,life.samples.fox,life.samples.goat,life.samples.squirrel]){
    const eye={x:focus.x,y:focus.y+18,z:focus.z};
    for(let frame=0;frame<2600;frame++){
      life.update(.05,eye,frame/110);
      for(const a of life.animals){
        if(a.aiDelay)continue;
        states.add(a.species+' '+a.state);
        assert.ok(Number.isFinite(a.x+a.y+a.z+a.yaw)&&land.heightAt(a.x,a.z)>0);
        if(a.gate)assert.ok(grid.open(a.x,a.z,.01));
        else assert.equal(grid.region[grid.cell(a.x,a.z)],a.range.component);
      }
    }
  }
  for(const k of Object.keys(species)){
    assert.ok(states.has(k+' drink'),k+' drinks');
    assert.ok(states.has(k+' forage')||states.has(k+' graze'),k+' feeds');
  }
  assert.ok(states.has('fox chase')&&states.has('rabbit flee')&&states.has('squirrel climb'));
});
