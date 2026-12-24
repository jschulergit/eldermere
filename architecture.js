import * as THREE from 'three';
import {pendingTexture} from './textures.js';
import {bridgeDeck,BuildingSurface,buildingGrain,boardUV} from './buildingSurfaces.js';
import {greatHall} from './great-hall.js';
import {lamps,lightField,afterDark} from './lamps.js';
import {towns,bridges} from './routes.js';
import {settlement,riverCourt,beacons} from './settlements.js';
import {crossing} from './crossings.js';

// Each precinct is assembled as a small set of static, material-sorted buffers.
// Distances are in metres. Local +Z runs towards the front of a building.
const π = Math.PI, τ = 2 * π, sides=[-1,1], {cos, sin, hypot, min, max, floor} = Math;
const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const plus = (a,b) => [a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const mul = (v,s) => [s*v[0],s*v[1],s*v[2]];
const norm = a => mul(a,1/(hypot(...a)||1));
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

export function villageTrees(){
  return [
    [-165,44,13],[-144,44,11,'gold'],[-121,16,13],[-115,33,9],
    [-102,17,14,'gold'],[-82,43,11],[-57,25,10],[-52,41,9,'gold'],
    [-162,66,13,'gold'],[-158,92,15],[-145,97,12],[-122,81,8,'gold'],
    [-100,66,9],[-93,102,14],[-78,89,10,'gold'],[-53,79,13],[-63,103,9],
    [-157,-84,12,'gold'],[-115,-86,11],[-142,-125,10,'pine']
  ].map(([x,z,h,type='oak'],i)=>({x,y:z<0?51:5,z,h,type,seed:((i+1)*.8963223)%1}));
}

export function buildArchitecture(scene,heightAt){
  const nightLights=lamps(scene);
  let paneHeat=0,borough=false;
  function nightPane(x,y,z,lit){
    const [u,v,w]=world([x,y,z]);
    const hash=Math.abs(sin(u*22.91+v*61.39+w*4.31)*4431.21)%1;
    paneHeat=!borough&&u>230?0:lit?1.05+.38*hash:hash>.44?.29+.7*hash:0;
    if(!paneHeat)return;
    const p=new THREE.Vector3(u,v,w);
    if(parent!==scene)parent.localToWorld(p);
    nightLights.source(p.toArray(),paneHeat*.62,4.3,0,paneHeat);
  }
  let seed=67381;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const materials={}, pitch={stone:3.38,tile:3.14,slate:5.85,wood:1.56,plaster:3.4,paving:3.48,floor:1.86,solid:1,glow:1,gold:1,cloth:1};
  const wait=[];
  function mapFor(name,colour=false){
    return pendingTexture('masonry/'+name+'.jpg',{srgb:colour,flipY:true,anisotropy:8},wait);
  }
  const mineral=buildingGrain('stone',wait),grain=buildingGrain('timber',wait);
  // Primary normal strength, fine normal, UV frequency and grain strength.
  const relief={
    stone:[1.2,mineral,4.14,.62],paving:[1.35,mineral,4.35,.72],plaster:[.86,mineral,4.8,.52],
    tile:[1.04,mineral,4.1,.38],slate:[.89,mineral,6.6,.44],floor:[.94,mineral,3.25,.57],
    wood:[1.12,grain,3.26,.74]
  };
  for(const kind of Object.keys(pitch)){
    const [strength,detail,scale,amount]=relief[kind]||[1];
    const map=detail?mapFor(kind,true):null;
    const arm=map?mapFor(kind+'-arm'):null;
    materials[kind]=new BuildingSurface({
      name:'Architecture · '+kind, vertexColors:true, map, normalMap:map?mapFor(kind+'-normal'):null,
      normalScale:new THREE.Vector2(strength,strength),roughnessMap:arm,aoMap:arm,aoMapIntensity:.7,
      roughness:kind==='gold'?.34:kind==='glow'?.24:kind==='floor'?.68:.94, metalness:kind==='gold'?.29:0,
      emissive:kind==='glow'?0xff8f31:0x000000, emissiveIntensity:.85,
      side:kind==='cloth'?THREE.DoubleSide:THREE.FrontSide,
    });
    if(detail)materials[kind].detail(detail,scale,amount);
  }
  materials.deck=bridgeDeck(materials.paving);
  pitch.deck=pitch.paving;
  // Tint the perimeter of the six frosted panes and keep the luminous
  // centre small enough for the adjoining brass and iron to stay visible.
  materials.glow.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 lanternUv;\n'+s.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n lanternUv=uv;');
    s.fragmentShader='varying vec2 lanternUv;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec2 pane=vec2(fract(lanternUv.x/.3351)-.5,lanternUv.y/.61-.44);
      float wick=exp(-dot(pane*pane,vec2(2.4,8.1)));
      totalEmissiveRadiance*=mix(vec3(.47,.36,.23),vec3(1.,1.22,1.35),wick);
    `);
  };
  // The bevelled leadwork, warm interior pools and reflected sky are
  // evaluated per pane. Thin lines filter away on distant facades.
  pitch.pane=1;
  materials.pane=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.21,metalness:.23});
  materials.pane.defines={...materials.pane.defines,USE_UV:''};
  materials.pane.onBeforeCompile=s=>{
    s.uniforms.afterDark=afterDark;
    s.vertexShader='attribute float heat; varying float paneHeat;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npaneHeat=heat;');
    s.fragmentShader='varying float paneHeat;uniform float afterDark;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>',`
      vec2 diamond=vec2(vUv.x*4.14+vUv.y*3.29,vUv.x*4.14-vUv.y*3.29);
      vec2 seams=abs(fract(diamond)-.5);
      vec2 w=max(vec2(.009),fwidth(diamond)*.47);
      vec2 line=1.-smoothstep(vec2(.028)-w,vec2(.028)+w,seams);
      float glass=1.-min(1.,max(line.x,line.y));
      float tint=fract(sin(dot(floor(diamond+.5),vec2(17.1,23.6)))*332.6);
      vec3 view=normalize(vViewPosition);
      float reflectedY=(vec4(reflect(-view,normal),0.)*viewMatrix).y;
      float sky=smoothstep(-.24,.35,reflectedY);
      float lit=step(.55,diffuseColor.r);
      float shade=smoothstep(.01,.3,vUv.y)*(1.-smoothstep(1.03,1.48,vUv.y));
      vec3 daylight=mix(vec3(.009,.013,.023),vec3(.071,.119,.164),sky);
      vec3 inside=vec3(1.,.52,.13)*(.31+.68*shade);
      diffuseColor.rgb=mix(vec3(.019,.016,.012),diffuseColor.rgb*.27,glass);
      totalEmissiveRadiance=mix(daylight,inside,lit)*(.69+.35*tint)*glass;
      if(afterDark>0.){
        float lead=mix(glass,.84,smoothstep(.06,.52,max(w.x,w.y)));
        vec3 candle=mix(vec3(1.,.285,.047),vec3(1.,.54,.183),smoothstep(.51,1.51,paneHeat));
        vec3 lantern=(daylight*.087+candle*paneHeat*(1.46+.84*shade))*(.68+.44*tint)*lead;
        // Stagger the first glow of each household as twilight deepens.
        float onset=.32*fract(paneHeat*7.53);
        totalEmissiveRadiance=mix(totalEmissiveRadiance,lantern,smoothstep(onset,.68+onset,afterDark));
      }
    `);
  };
  function feather(power,decay){
    const size=128,rgba=new Uint8Array(4*size*size);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const i=(x+y*size)*4;
      const u=Math.abs((x+.5)/size*2-1),v=Math.abs((y+.5)/size*2-1);
      const r=(u**power+v**power)**(1/power);
      rgba[i]=rgba[i+1]=rgba[i+2]=255;
      rgba[i+3]=255*max(0,1-r**decay)**2;
    }
    const t=new THREE.DataTexture(rgba,size,size);
    t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
    t.generateMipmaps=true;t.needsUpdate=true;
    return t;
  }
  for(const kind of ['sill','shade']){
    materials[kind]=new THREE.MeshBasicMaterial({
      color:0x161111,transparent:true,depthWrite:false,opacity:.54,
      map:kind==='sill'?feather(8,3.7):feather(2,2.6)
    });
    pitch[kind]=1;
  }
  function shade(x,z,w,d=w,h=.034){
    const a=w*.5,b=d*.5;
    face(w===d?'shade':'sill',0xffffff,[x-a,h,z+b],[x+a,h,z+b],[x+a,h,z-b],[x-a,h,z-b],
      [[0,0],[1,0],[1,1],[0,1]]);
  }
  let data={}, parent=scene;
  const colorMap = new Map();
  function tint(hex) {
    if(!colorMap.has(hex))colorMap.set(hex,new THREE.Color(hex).toArray());
    return colorMap.get(hex);
  }
  function flush(name,decorate){
    for(const [key,attr] of Object.entries(data)){
      const geom=new THREE.BufferGeometry();
      // Three selects 16- or 32-bit indices from the largest vertex ID.
      geom.setIndex(attr.indices);
      for(const [attrKey,array] of Object.entries(attr)){
        if(attrKey==='indices')continue;
        geom.setAttribute(attrKey,new THREE.Float32BufferAttribute(array,attrKey==='uv'?2:attrKey==='heat'?1:3));
      }
      const mesh=new THREE.Mesh(geom,decorate?decorate(materials[key],key):materials[key]);
      mesh.name=name+' · '+key;
      mesh.castShadow=!['solid','glow','shade','sill'].includes(key); mesh.receiveShadow=!materials[key].transparent;
      parent.add(mesh);
    }
    data={};
  }
  let origin=[0,0,0],yaw=0,cs=1,sn=0;
  function rotate([x,y,z]){return [x*cs+z*sn,y,z*cs-x*sn]}
  function world(v){return plus(origin,rotate(v))}
  function place(x,y,z,theta,fn){
    const old=origin,rot=yaw;
    origin=world([x,y,z]); yaw+=theta;
    cs=cos(yaw); sn=sin(yaw);
    fn();
    origin=old; yaw=rot; cs=cos(yaw); sn=sin(yaw);
  }
  function face(key,hex,a,b,c,d,uv,shades){
    if(key==='tile'&&(hex===slate||hex===slate2||hex===0x497571))key='slate';
    const bundle=data[key]??={position:[],normal:[],uv:[],color:[],indices:[]};
    const points=[world(a),world(b),world(c),d&&world(d)];
    const col=tint(hex),localNormal=norm(cross(sub(b,a),sub(c,a))),normal=rotate(localNormal);
    if(!uv&&key==='wood'&&d)uv=boardUV(a,b,c,d);
    if(!uv&&(key==='stone'||key==='paving'||key==='floor'||key==='plaster')){
      // Align courses in building space. In particular a horizontal bridge
      // beam must not turn the masonry 90 degrees at every new section.
      const [nx,ny,nz]=localNormal.map(Math.abs);
      const project=ny>Math.max(nx,nz)?p=>[p[0],-p[2]]:
                    nx>nz?p=>[p[2],p[1]]:p=>[p[0],p[1]];
      uv=[project(a),project(b),project(c),d&&project(d)];
    }
    if(!uv){
      const u=hypot(...sub(b,a)),v=hypot(...sub(d||c,a));
      uv=(key==='wood'&&u>v)?[[0,0],[0,u],[v,d?u:u*.5],[v,0]]:[[0,0],[u,0],[d?u:u*.5,v],[0,v]];
    }
    const scale=pitch[key];
    // Share only the diagonal within this face. Adjacent faces have their
    // own normals, UVs, tint and (on a window) pane heat.
    const first=bundle.position.length/3;
    bundle.indices.push(first,first+1,first+2);
    if(d)bundle.indices.push(first,first+2,first+3);
    for(let k=0;k<(d?4:3);k++){
      bundle.position.push(...points[k]); bundle.normal.push(...normal);
      if(key==='pane')(bundle.heat??=[]).push(paneHeat);
      bundle.uv.push(uv[k][0]/scale,uv[k][1]/scale);
      const m=shades?shades[k]:1;
      bundle.color.push(m*col[0],m*col[1],m*col[2]);
    }
  }
  function panel(k,c,x,y,z,w,h,a=1,b=1){
    face(k,c,[x-w/2,y,z],[x+w/2,y,z],[x+w/2,y+h,z],[x-w/2,y+h,z],null,[a,a,b,b]);
  }
  // Boxes use a base height, not a centre height.
  function box(k,c,x,y,z,w,h,d,lo=.9,hi=1){
    const l=x-w/2,r=x+w/2,a=z-d/2,b=z+d/2,t=y+h;
    const A=[l,y,b],B=[r,y,b],C=[r,t,b],D=[l,t,b],E=[l,y,a],F=[r,y,a],G=[r,t,a],H=[l,t,a];
    const ramp=[lo,lo,hi,hi];
    face(k,c,A,B,C,D,null,ramp); face(k,c,F,E,H,G,null,ramp);
    face(k,c,E,A,D,H,null,ramp); face(k,c,B,F,G,C,null,ramp);
    face(k,c,D,C,G,H); face(k,c,E,F,B,A,null,[.58,.58,.58,.58]);
  }
  function beam(k,c,a,b,size,depth=size){
    const dir=norm(sub(b,a)),u=mul(norm(cross(dir,Math.abs(dir[2])<.96?[0,0,1]:[1,0,0])),size*.5);
    const v=mul(norm(cross(dir,u)),depth*.5);
    const pts=[plus(u,v),sub(v,u),mul(plus(u,v),-1),sub(u,v)];
    const low=pts.map(p=>plus(a,p)), high=pts.map(p=>plus(b,p));
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      face(k,c,low[i],low[j],high[j],high[i]);
    }
    face(k,c,...high); face(k,c,...low.reverse());
  }
  function round(k,c,x,y,z,r,R,h,n=20,baseShade=.86,topShade=1,cap=true){
    const chord=τ/n,arc=chord*(r+R)/2,l=hypot(h,R-r);
    const v=(i,r,h)=>[x+r*sin(i*chord),y+h,z+r*cos(i*chord)];
    for(let i=0;i<n;i++){
      const a=v(i,r,0),b=v(i+1,r,0),d=v(i,R,h),e=v(i+1,R,h);
      face(k,c,a,b,e,R?d:null,[[i*arc,0],[(i+1)*arc,0],[(i+.5)*arc+R*chord*.5,l],[(i+.5)*arc-R*chord*.5,l]],
        [baseShade,baseShade,topShade,topShade]);
      if(R&&cap)face(k,c,[x,y+h,z],d,e,null,k==='wood'?[[x,-z],[d[0],-d[2]],[e[0],-e[2]]]:null);
    }
  }
  const stone=0xddd3bd, rim=0xffeed1, base=0x928a7d, iron=0x373740, dark=0x24232a,
    slate=0x496480, slate2=0x435671, oak=0x70402a, timber=0x573325, ivory=0xffebc4,
    gold=0xf7b24c, red=0xaf2331, blue=0x214261, glow=0xffca6a;

  // A portal is drawn on the +Z plane. Each curve is built from tapered
  // voussoirs, with a recessed coloured pane behind the stonework.
  function lancet(x,y,z,w,h,lit=false,door=false,trim=.14){
    if(!door)nightPane(x,y+h*.47,z+.4,lit);
    const r=w*.5,start=h-r*1.42,pane=door?0x543124:lit?glow:0x344154;
    const key=door?'wood':'pane', edge=door?stone:rim;
    panel('solid',dark,x,y,z,w,start);
    panel(key,pane,x,y,z+.014,w*.86,start);
    for(const s of [-1,1]){
      box('stone',edge,x+s*(r+trim/2),y,z,trim,start,.22);
      let prev=[x+s*r,y+start,z+.02],outer=[x+s*(r+trim),y+start,z+.02];
      for(let i=1;i<=4;i++){
        const f=i/4,X=s*cos(f*π*.5),Y=(1-(1-f)**1.55)*.63+f*.79;
        const next=[x+r*X,y+start+r*Y,z+.02], out=[x+(r+trim)*X,y+start+(r+trim)*Y,z+.02];
        const center=[x,y+start,z+.02];
        face(key,pane,center,s===1?prev:next,s===1?next:prev);
        face('stone',edge,...(s===1?[prev,outer,out,next]:[next,out,outer,prev]));
        prev=next;outer=out;
      }
    }
    if(door){
      const count=max(2,floor(w/.32));
      for(let i=1;i<count;i++) panel('solid',dark,x-r+w*i/count,y,z+.03,.025,start);
      for(const v of [.22,.74])box('solid',iron,x,y+start*v,z+.034,w*.91,.09,.05);
      box('wood',timber,x,y,z+.05,.07,h,.07);
    }else{
      box('stone',edge,x,y-.15,z,w+.4,.16,.42);
      panel('solid',dark,x,y,z+.045,.06,h);
      panel('solid',dark,x,y+start*.65,z+.046,w,.07);
      if(w>1.5)panel('solid',dark,x,y+start,z+.046,w,.1);
    }
  }
  const flags=[];
  function flag(x,y,z,length,vertical=false){
    const strips=24,g=new THREE.BufferGeometry(),verts=[],colors=[];
    const put=(u,v,hex)=>{verts.push(u,v,0);colors.push(...tint(hex))};
    for(let i=0;i<strips;i++){
      const a=i/strips,b=(i+1)/strips;
      for(let j=0;j<5;j++){
        const t=[0,.05,.46,.54,.95,1];
        const color=j===0||j===4||(j===2&&i<16)||(i>=6&&i<8)?gold:red;
        const c=t[j],d=t[j+1];
        put(a,c,color);put(b,c,color);put(b,d,color);
        put(a,c,color);put(b,d,color);put(a,d,color);
      }
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    const pos=new THREE.BufferAttribute(new Float32Array(verts.length),3);
    g.setAttribute('position',pos);
    const m=new THREE.Mesh(g,materials.cloth);
    m.position.set(...world([x,y,z])); m.rotation.y=vertical?yaw:-.24;
    m.castShadow=true; m.receiveShadow=true;
    m.name='Gilded standard';
    parent.add(m);
    flags.push({verts,g,pos,length,vertical,phase:rnd()*τ,parent,lastTime:null});
  }
  function animateFlags(t){
    for(const flag of flags){
      if(!flag.parent.visible||flag.lastTime===t)continue;
      flag.lastTime=t;
      const {verts,g,pos,length:L,vertical,phase}=flag;
      for(let j=0;j<verts.length;j+=3){
        const u=verts[j],v=verts[j+1],a=u*7+phase-t*3.4;
        const wave=(.075*sin(a-v*.7)+.018*cos(2.6*a+v*2))*u*L;
        if(vertical)pos.setXYZ(j/3,(v-.5)*L*.38,-u*L*(1-.22*Math.abs(v-.5)),.31*wave+.1*u);
        else pos.setXYZ(j/3,u*L,(.5-v)*L*.34*(1-u*.91)-L*u*.13+wave*.4,wave);
      }
      pos.needsUpdate=true;
      g.computeVertexNormals();
    }
  }
  function finial(x,y,z,h,standard=0){
    round('gold',gold,x,y,z,.16,.05,h,8);
    round('gold',gold,x,y+h-.34,z,.09,.235,.21,8);
    round('gold',gold,x,y+h-.13,z,.235,0,.46,8);
    if(standard)flag(x,y+h-.34,z,standard);
  }
  function spire(y,r,h,count=20,roof=slate){
    round('wood',timber,0,y-.3,0,r*.82,r,.32,count,.7,.88,false);
    round('tile',roof,0,y,0,r,r*.78,h*.14,count,.82,1,false);
    round('tile',roof,0,y+h*.14,0,r*.78,r*.38,h*.48,count,.91,1,false);
    round('tile',roof,0,y+h*.62,0,r*.38,r*.085,h*.38,count,.84,1);
    round('gold',gold,0,y+h*.98,0,r*.10,0,h*.055,12);
    if(r>3){
      round('wood',oak,0,y-.11,0,r*1.004,r*1.004,.12,count,.65,.91,false);
      for(let j=0;j<8;j++){
        const v=(f,g)=>[g*r*sin(τ*j/8),y+f*h,g*r*cos(τ*j/8)];
        const tint=roof===slate||roof===slate2?0x58697d:0x8a452c;
        beam('solid',tint,v(0,1),v(.14,.78),.085);
        beam('solid',tint,v(.14,.78),v(.62,.38),.078);
        beam('solid',tint,v(.62,.38),v(.98,.10),.064);
      }
    }
  }
  function tower(x,z,r,h,peak=0,standard=0,roof=slate){
    place(x,0,z,0,()=>{
      shade(0,0,(r+1.2)*3.39);
      const n=24, battlements=r>5?16:12;
      round('stone',base,0,-2,0,r+1.25,r+.18,5.6,n,.32,.93,false);
      round('stone',rim,0,3.25,0,r+.46,r+.24,.55,n,.78,1,false);
      round('stone',stone,0,3.5,0,r,r,h-5.3,n,.83,.98,false);
      for(let y=h-5.7;y>6;y-=7.9){
        round('stone',rim,0,y-.64,0,r+.18,r+.16,.28,n,.75,1,false);
        for(let i=0;i<8;i++)place(0,0,0,i*τ/8+π/n,()=>{
          const big=y>17;
          lancet(0,y,r,big?.98:.62,big?3.04:2.15,rnd()<.17,false,.13);
        });
      }
      for(let i=0;i<battlements;i++)place(0,0,0,i*τ/battlements,()=>{
        box('stone',stone,0,h-2.9,r,.55,.95,.5);
        box('stone',rim,0,h-2.38,r+.16,.65,.65,.88);
      });
      round('stone',rim,0,h-2,0,r+.19,r+.76,.65,n,.46,.87,false);
      round('stone',stone,0,h-1.36,0,r+.7,r+.7,1.37,n,.8,1,true);
      round('stone',rim,0,h-.19,0,r+.82,r+.82,.26,n,.75,1,false);
      if(peak){
        round('wood',oak,0,h,0,r+.28,r+.28,.84,n,.97,.5,false);
        spire(h+.7,r+1.5,peak,n,roof);
        finial(0,h+peak+.65,0,standard?3.6:1.55,standard);
        if(r>5){
          for(let j=0;j<4;j++)place(0,0,0,j*π*.5,()=>{
            const zp=r+.19;
            box('stone',stone,0,h+.79,zp-1,1.65,2.58,2.4);
            lancet(0,h+1.24,zp+.216,.64,1.67,rnd()<.4);
            place(0,0,zp-.45,0,()=>spire(h+3.34,1.45,4.2,8,slate2));
          });
        }
      }else{
        for(let i=0;i<battlements;i++)place(0,0,0,i*τ/battlements,()=>{
          const w=(r+.45)*τ/battlements*.57;
          box('stone',stone,0,h,r+.28,w,1.05,.86);
          box('stone',rim,0,h+1.02,r+.28,w+.14,.23,1.03);
        });
        if(standard)finial(0,h,0,5.55,standard);
      }
    });
  }
  const line=(a,b,f)=>{
    const dx=b[0]-a[0],dz=b[1]-a[1],span=hypot(dx,dz);
    place((b[0]+a[0])/2,0,(b[1]+a[1])/2,Math.atan2(-dz,dx),()=>f(span));
  };
  function rampart(a,b,h){
    line(a,b,w=>{
      shade(0,0,w+7,9);
      box('stone',stone,0,-2,0,w,h+2,2.7,.4,.92);
      box('stone',base,0,-1,0,w,3.1,3.42,.55,.86);
      box('stone',rim,0,2.03,0,w,.32,3.56);
      box('stone',rim,0,h-.43,0,w,.47,3.13,.74,.95);
      box('stone',stone,0,h,1.06,w,.67,.81);
      const count=Math.ceil(w/2.24);
      for(let j=0;j<count;j++){
        const x=(j+.5)*w/count-w*.5;
        box('stone',stone,x,h+.65,1.06,1.21,.93,.81);
        box('stone',rim,x,h+1.55,1.06,1.36,.19,1);
        if(j%3===0){
          box('stone',rim,x,.08,1.61,1.02,h-.6,.81,.49,.87);
          box('stone',rim,x,.08,1.99,1.15,2.91,.65,.45,.91);
        }else if(j%3===1){
          panel('solid',dark,x+.72,h-3.46,1.36,.17,1.62);
          panel('solid',dark,x+.72,h-2.7,1.37,.64,.14);
        }
      }
    });
  }

  // Tiled gable and fascia. The ridge runs parallel to Z.
  function gable(y,w,d,h,roof,wallKey,wall,over=.54){
    const r=w*.5,b=d*.5,R=r+over,B=b+over,t=y+h,Y=y-over*h/r;
    for(const s of [1,-1])place(0,0,0,s===1?0:π,()=>{
      face(wallKey,wall,[-r,y,b],[r,y,b],[0,t,b],null,[[0,0],[w,0],[r,h]],[.97,.97,.58]);
      face('tile',roof,[R,Y,B],[R,Y,-B],[0,t,-B],[0,t,B]);
      face('wood',timber,[R,Y-.12,-B],[R,Y-.12,B],[0,t-.12,B],[0,t-.12,-B]);
      box('wood',oak,R,Y-.21,0,.17,.27,2*B+.15);
      if(w>5){
        for(let z=-B+.19;z<B;z+=.73){
          beam('wood',timber,[R-.46,Y-.23+.46*h/r,z],[R+.064,Y-.29,z],.114);
        }
        box('wood',timber,R-.095,Y-.27,0,.24,.082,2*B);
        for(let j=0;j<2;j++){
          const x=R-.035-j*.24;
          beam('tile',roof,[x,Y+(R-x)*h/r+.028,-B],[x,Y+(R-x)*h/r+.028,B],.071);
        }
      }
      for(const a of [-1,1])beam('wood',oak,[a*R,Y-.04,B],[0,t,B],.25);
    });
    box('tile',roof,0,t-.09,0,.29,.21,2*B+.24);
    if(w>5)for(let j=-B-.08;j<B-.1;j+=.62)box('tile',roof,0,t+.069,j+.3,.334,.122,.598);
  }

  function castle(){
    const corners=[[-8,34],[-29,24],[-36,-5],[-25,-29],[22,-31],[36,-7],[29,24],[8,34]];
    for(let i=1;i<corners.length;i++)rampart(corners[i],corners[i-1],i===4?11.5:9.24);
    tower(-29,24,4.7,16,12,0,slate2);
    tower(29,24,4.88,14,0,5.6);
    tower(-36,-5,4.5,13);
    tower(36,-7,4.56,19,12,0,slate2);
    tower(-25,-29,5.3,23,14);
    tower(22,-31,5.45,18);
    // Gatehouse, raised portcullis and coats of arms.
    for(const x of [-8,8]){
      tower(x,34,4.1,13,8.38,0,slate);
      flag(x,10.72,38.43,5.15,true);
    }
    box('stone',base,0,-.08,34,9,.2,8);
    box('stone',stone,0,7.3,34,12,3.12,5.2);
    for(const s of [-1,1]){
      place(0,0,34,s===1?0:π,()=>{
        for(const side of [-1,1]){
          box('stone',stone,4.4*side,-.55,1.3,2.91,7.87,2.6);
          beam('stone',stone,[side*3.5,4.96,1.17],[0,8,1.17],1.53,2.77);
          beam('stone',rim,[side*3.2,4.43,2.6],[0,7.36,2.6],.48,.29);
          box('stone',rim,side*3.17,0,2.54,.48,4.71,.37);
        }
        box('stone',rim,0,10.17,2.57,11,.32,.48);
        for(let i=-2;i<=2;i++)box('stone',stone,i*2.3,10.44,2.14,1.14,1.23,.95);
      });
    }
    for(let i=-6;i<=6;i++){
      const bottom=5.14-.06*Math.abs(i);
      box('wood',timber,i*.46,bottom,34,.135,2.47,.135);
    }
    box('wood',timber,0,5.53,34,6,.24,.32);
    // Wrought portcullis tips, gate chains and stone mouldings.
    for(let i=-6;i<=6;i++){
      const y=5.14-.06*Math.abs(i);
      round('solid',iron,i*.46,y-.21,34,.007,.108,.24,5);
      box('gold',0x9e7041,i*.46,5.58,34.181,.079,.084,.039);
    }
    for(const s of [-1,1]){
      for(let j=0;j<9;j++){
        box('stone',j%2?0xeadbc1:stone,s*3.38,j*.51,36.66,.58,.492,.47);
      }
      beam('solid',iron,[s*2.74,5.66,34],[s*2.64,8.27,35.9],.081);
      lantern(s*4.23,3.01,36.68);
      for(const x of [2.75,5.55,8.29]){
        box('stone',rim,s*x,.07,6.68,.59,.52,.73,.61,.91);
        box('stone',stone,s*x,.55,6.77,.49,7.73,.52,.62,.92);
        for(const y of [.63,2.54,7.89,8.29])box('stone',rim,s*x,y,6.77,.67,.17,.71);
        box('stone',stone,s*x,8.37,6.75,.73,.42,.72);
        round('stone',rim,s*x,8.78,6.75,.53,.008,1.24,4);
      }
      lantern(s*2.8,2.93,7.18);
      for(let i=0;i<7;i++){
        const z=9.48+i*3.8;
        box('stone',stone,s*4.76,-.06,z,2.59,.31,3.48);
        box('plaster',0x635234,s*4.76,.22,z,2.38,.071,3.32);
        for(const q of sides){
          box('stone',rim,s*4.76+q*1.17,.23,z,.17,.2,3.47);
          box('stone',rim,s*4.76,.23,z+q*1.66,2.35,.2,.17);
        }
        for(let j=0;j<3;j++)planter(s*4.73,.58,z-.9+.63*j);
      }
    }
    const shield=(z,y,w)=>{
      for(let k=0;k<2;k++){
        const r=w*(1-k*.135)*.5,Z=z+k*.058,col=k?0x762135:gold;
        panel(k?'cloth':'gold',col,0,y-.32*r,Z,r*2,1.34*r);
        face(k?'cloth':'gold',col,[-r,y-.32*r,Z],[0,y-1.35*r,Z],[r,y-.32*r,Z]);
      }
      for(let j=0;j<16;j++){
        const a=τ*j/16,f=(a,r)=>[cos(a)*w*r,y+sin(a)*w*r,z+.094];
        face('gold',j%2?gold:rim,f(a-.21,.094),f(a,j%2?.237:.39),f(a+.21,.094));
        face('gold',gold,[0,y,z+.094],f(a,.094),f(a+τ/16,.094));
      }
    };
    shield(36.91,8.92,1.93);shield(6.89,9.37,1.65);
    // Tall keep, backed by the palace and its lantern.
    place(0,0,-3,0,()=>{
      box('stone',stone,0,10.29,0,30,11.72,19,.89,.96);
      for(const y of [10.49,17.27,21.61])box('stone',rim,0,y,0,30.9,.44,19.96);
      for(const s of [-1,1])box('stone',rim,s*11.89,3.77,0,7.12,.44,19.96);
      for(const s of [-1,1])place(0,0,0,s===1?0:π,()=>{
        for(const x of [-11,-7,-3.5,0,3.5,7,11]){
          if(x!==0&&(s<0||Math.abs(x)>8))lancet(x,5.34,9.54,1.3,3.92,rnd()<.3);
          lancet(x,11.43,9.54,1.67,4.95,rnd()<.27);
          lancet(x,18.22,9.54,1.1,2.7,rnd()<.21);
        }
        if(s<0)lancet(0,0,9.55,3.7,7.3,false,true,.39);
        for(const x of [-5.32,5.32])flag(x,16.81,10.14,6.5,true);
      });
      place(0,0,0,π*.5,()=>gable(22,19,30,11.47,slate2,'stone',stone,.88));
    });
    tower(-15.8,5,5.32,27,15,0,slate);
    tower(15.8,5,5.12,23.1,13,0,slate);
    tower(16,-13,5.81,32.3,17.5,5.9,slate);
    tower(-15.62,-15.37,6.91,29,15.1,0,slate2);
    tower(1,-18.8,7.31,39.5,19.87,7.8,slate);
    box('paving',stone,0,-.16,21,6,.27,29);
    for(const s of [-1,1]){
      box('stone',rim,s*3.16,-.1,20,.44,.34,26);
      for(let j=0;j<4;j++){
        const z=10+j*6.04;
        box('stone',stone,s*3.16,.2,z,.78,1.34,.78);
        round('stone',rim,s*3.16,1.52,z,.51,.28,.57,8);
        round('gold',gold,s*3.16,2.09,z,.18,0,.55,8);
      }
    }
    flush('Citadel');
    place(0,0,-3,0,()=>greatHall({scene,world,materials,pitch,place,box,beam,panel,round,lancet,face,shade,flush,finial}));
  }
  place(-135,51,-105,0,castle);

  const chimneys=[],windowSeats=[];
  const tiles=[0xa34a2f,0x99422d,0xc06039,0xb35937,0xaa6047,0x823f32,0x9e452c];
  const walls=[0xffebc8,0xf5ddbb,0xecce96,0xfce0b3,0xffdfbc,0xe2bb91];
  const pick=values=>values[floor(rnd()*values.length)];
  function window(x,y,z,w=1.12,h=1.44,shutter=null){
    const lit=rnd()<.22;
    nightPane(x,y+h*.48,z+.38,lit);
    box('wood',timber,x,y-.11,z,w+.24,h+.24,.14);
    panel('pane',lit?glow:0x32353e,x,y,z+.083,w,h);
    panel('wood',timber,x,y,z+.098,.078,h);
    panel('wood',timber,x,y+h*.56,z+.106,w,.073);
    box('wood',oak,x,y-.17,z+.085,w+.43,.14,.36);
    box('wood',oak,x,y+h+.02,z+.067,w+.36,.116,.21);
    for(const s of [-1,1])box('wood',oak,x+s*(w+.09)*.5,y,z+.094,.086,h,.112);
    if(shutter)for(const i of [-1,1]){
      const xx=x+i*(w*.72+.17);
      box('wood',shutter,xx,y,z+.054,w*.44,h,.08);
      for(const s of [-1,1]){
        panel('wood',timber,xx+s*w*.076,y,z+.103,.011,h);
        const Y=y+h*.5+s*(h*.5-.183);
        panel('solid',iron,xx,Y,z+.118,w*.43,.079);
        panel('gold',0xb69061,xx+i*w*.126,Y+.018,z+.123,.045,.042);
      }
    }
  }
  function planter(x,y,z){
    box('wood',oak,x,y-.33,z+.32,1.36,.33,.41);
    box('solid',0x362a1e,x,y-.013,z+.32,1.24,.033,.35);
    for(const i of [-1,1]){
      box('solid',iron,x+.49*i,y-.33,z+.33,.065,.34,.445);
      box('wood',timber,x+.49*i,y-.46,z+.25,.14,.16,.48);
    }
    const colors=[0xeda047,0xcc354e,0xffe3aa,0xedafcc];
    for(let j=0;j<13;j++){
      const X=x-.6+j*.1,Y=y+.063+.118*sin(j*5),Z=z+.37+.091*sin(j*13);
      for(const s of sides){
        const a=j*1.61+s,r=.16+.065*cos(a);
        const v=(u,v,w)=>[X+u,Y+v,Z+w];
        face('cloth',s>0?0x618447:0x3e6324,v(0,-.131,0),v(-.091,.021,.081),v(s*r,.083,.296),v(.042,.048,.12));
      }
      if(j%3===0)continue;
      const c=colors[j%4];
      const p=(a,r,H)=>[X+r*cos(a),Y+H+r*sin(a)*.7,Z+.1+r*sin(a)*.69];
      for(let k=0;k<6;k++){
        const a=k*τ/6+j;
        face('cloth',c,p(0,0,.078),p(a-.56,.071,.098),p(a,.116,.136),p(a+.56,.078,.098),null,[.59,.85,1,.87]);
      }
      round('cloth',0xf7c754,X,Y+.086,Z+.11,.033,0,.031,5);
    }
  }
  function lantern(x,y,z){
    const p=new THREE.Vector3(...world([x,y+.025,z+.442]));
    if(parent!==scene)parent.localToWorld(p);
    nightLights.source(p.toArray(),3.3,6.7,4.95);
    box('wood',oak,x,y+.41,z+.21,.079,.088,.63);
    beam('solid',iron,[x,y+.37,z+.05],[x,y+.12,z+.26],.045);
    round('solid',iron,x,y-.24,z+.442,.196,.196,.088,6);
    round('glow',glow,x,y-.16,z+.442,.147,.165,.368,6);
    round('solid',iron,x,y+.21,z+.442,.23,.049,.181,6);
    for(let i=0;i<6;i++)box('solid',iron,x+.155*sin(i*τ/6),y-.18,z+.442+.155*cos(i*τ/6),.026,.391,.027);
  }
  function cottage(w,d,tall=false,inn=false,style=null){
    const tile=style?.tile??pick(tiles),plaster=style?.wall??pick(walls),shutter=style?.shutter??pick([0x597467,oak,0x457073,0x9e5733]);
    const lower=3.37,H=lower+(tall?2.94:0),r=w/2,b=d/2,R=w*(.48+rnd()*.25);
    const e=tall?.23:0;
    if(style&&!style.detail){
      box('plaster',plaster,0,-1.1,0,w+2*e,H+1.1,d+2*e,.38,.9);
      for(const s of sides)place(0,0,0,s<0?π:0,()=>{
        const a=r+e,Z=b+e;
        face('plaster',plaster,[-a,H,Z],[a,H,Z],[0,H+R,Z]);
        face('tile',tile,[a+.54,H-.54*R/a,Z+.54],[a+.54,H-.54*R/a,-Z-.54],[0,H+R,-Z-.54],[0,H+R,Z+.54]);
        panel('wood',timber,0,H-.22,Z+.015,2*a,.21);
        for(const side of sides){
          panel('wood',timber,side*(a-.1),0,Z+.01,.18,H);
          panel('solid',dark,side*w*.32,1,Z+.02,1,1.35);
          if(tall)panel('solid',dark,side*w*.32,4,Z+.02,1,1.36);
        }
        panel('wood',timber,0,0,Z+.01,1.48,2.59);
      });
      return;
    }
    shade(0,0,w+(style?4:6),d+(style?4:6));
    box('stone',base,0,-1.15,0,w+.13,1.78,d+.13,.45,.82);
    box('plaster',plaster,0,.56,0,w,lower-.51,d,.62,.89);
    if(tall)box('plaster',plaster,0,lower,0,w+e*2,H-lower,d+e*2,.94,.82);
    for(let j=0;j<4;j++)place(0,0,0,j*π*.5,()=>{
      const W=j%2?d:w,z=(j%2?w:d)/2;
      for(let level=0;level<=(tall?1:0);level++){
        const y=level*lower,Y=level?H:lower,offset=e*level,Z=z+offset;
        const bays=W>10.9?4:3,span=(W+offset*2)/bays;
        if(!j&&!level){
          for(const s of [-1,1])box('wood',timber,s*(W*.25+.53),.51,Z,W*.5-.86,.21,.23);
        }else box('wood',timber,0,level?y-.01:.51,Z,W+.23+2*offset,.21,.23);
        box('wood',timber,0,Y-.22,Z,W+.21+2*offset,.24,.23);
        for(let i=0;i<=bays;i++){
          const x=(i-bays/2)*span;
          box('wood',timber,x,y+.05,Z,.19,Y-y-.11,.2);
          if(i===bays)continue;
          if(tall&&!level){
            beam('wood',oak,[x,lower-.81,Z],[x,lower-.08,Z+.47],.14);
          }
          const xx=x+span*.5;
          if(!level&&j===0&&i===1){
            lancet(xx,.09,Z+.095,1.48,2.75,false,true,.19);
            box('stone',stone,xx,-.08,Z+.33,2.03,.24,.76);
            for(const s of [-1,1]){
              const X=xx+s*.406;
              panel('solid',iron,X,.85,Z+.153,.26,.43);
              box('gold',0xb8894b,X,1.07,Z+.181,.078,.08,.118);
              for(let k=0;k<8;k++){
                const p=k=>[X+.09*cos(τ*k/8),1.024+.108*sin(τ*k/8),Z+.226];
                beam('gold',gold,p(k),p(k+1),.029);
              }
            }
            lantern(xx-1.165,1.94,Z+.06);
            for(const s of [-1,1]){
              for(let k=0;k<5;k++)box('stone',k%2?stone:rim,xx+.86*s,.19+.306*k,Z+.163,.255,.286,.235);
            }
            if(inn){
              box('wood',timber,r-.22,2.44,Z+2.88,.135,.15,1.62);
              box('wood',oak,r-.22,1.57,Z+3.11,.14,.87,.98);
              round('gold',gold,r-.22,1.89,Z+3.12,.17,.17,.14,6);
            }
          }else if(level||rnd()>.22){
            window(xx,y+(level?.69:1.06),Z+.035,1.02,1.38,(span>2.61&&rnd()<.72)?shutter:null);
            const planted=(j===0&&level===1)||(j===0&&i===2)||(j===1&&level&&i===1);
            if(planted)planter(xx,y+(level?.62:1),Z+.04);
            // Record actual sills so the ground-floor boxes follow the random
            // window layout, never the neighbouring door or a braced bay.
            if(!level&&!borough)windowSeats.push({at:world([xx,1,Z+.04]),yaw,side:j,bay:i,planted});
          }else{
            beam('wood',oak,[x,y+.65,Z+.038],[x+span,Y-.22,Z+.038],.14);
          }
        }
        if(level||!tall)for(const s of [-1,1]){
          const x=s*(W*.5+offset-.23);
          box('wood',oak,x,Y-.46,Z+.077,.24,.42,.25);
          box('wood',timber,x,Y-.19,Z+.12,.3,.15,.31);
          box('solid',iron,x,Y-.36,Z+.221,.081,.085,.043);
        }
      }
      if(j%2===0){
        const Z=z+e+.036;
        for(const s of [-1,1]){
          beam('wood',oak,[s*(r+e),H,Z],[0,H+R,Z],.22);
          beam('wood',timber,[s*r*.74,H+.13,Z],[s*1.33,H+R*.39,Z],.17);
          box('wood',timber,s*1.31,H,Z,.16,R*(1-1.33/(r+e)),.16);
        }
        box('wood',timber,0,H+R*.43,Z,.16,R*.56,.16);
        box('wood',timber,0,H+R*.42,Z,(w+e*2)*.59,.17,.17);
        window(0,H+.26,Z,.95,min(1.45,R*.39));
        if(!tall&&j===0&&!borough)windowSeats.push({at:world([0,H+.16,Z]),yaw,side:j,gable:true});
      }
    });
    gable(H,w+2*e,d+2*e,R,tile,'plaster',plaster);
    const sx=rnd()>.5?1:-1,sz=rnd()>.5?1:-1,X=r*sx*.52,Z=b*sz*.43;
    if(inn||!tall)chimneys.push(world([X,H+R*.77+.79,Z]));
    box('stone',stone,X,H,Z,.97,R*.77,1.08,.6,.96);
    for(let j=0;j<3;j++)box('stone',j%2?stone:0xb47c5c,X,H+R*.77-.58+j*.19,Z,1.071,.103,1.17);
    box('stone',rim,X,H+R*.77,Z,1.18,.22,1.3);
    for(const s of [-1,1]){
      round('tile',tile,X,H+R*.77+.2,Z+s*.28,.22,.19,.47,8);
      round('tile',tile,X,H+R*.77+.62,Z+s*.28,.22,.22,.13,8);
      round('solid',dark,X,H+R*.77+.75,Z+s*.28,.16,.16,.012,8);
    }
    if(tall||rnd()>.34){
      for(const s of [-1,1])place(0,0,0,s*π*.5,()=>{
        const D=(s*sx>0?sz:-sz)*b*.43,Y=H+R*.22;
        place(D,Y,r*.42,0,()=>{
          box('plaster',plaster,0,0,0,1.97,1.92,r*.68,.68,.96);
          window(0,.16,r*.34+.012,1.27,1.34);
          gable(1.92,1.97,r*.68,1.28,tile,'plaster',plaster,.17);
        });
      });
    }
    if(inn){
      for(const a of [-1,1]){
        box('wood',timber,a*(r-.22),0,b+2.29,.23,2.76,.23);
        box('stone',stone,a*(r-.22),.01,b+2.29,.41,.39,.41);
        box('wood',oak,a*(r-.22),2.26,b+2.29,.37,.19,.37);
        beam('wood',oak,[a*(r-.22),1.91,b+2.29],[a*(r-1.05),2.52,b+2.29],.128);
        beam('wood',oak,[a*(r-.22),2.55,b+2.5],[a*(r-.22),3.45,b+.08],.15);
      }
      box('wood',timber,0,2.46,b+2.28,w,.21,.2);
      face('tile',tile,[-r,2.48,b+2.68],[r,2.48,b+2.68],[r,3.47,b],[-r,3.47,b]);
    }
  }
  const plots=[
    [-132,35,10.39,11.56,.06,1,1],[-131,16,9.8,9.2,-.24,0],
    [-93,36,9.03,10.7,-.09,1],[-70,34,10.23,12,.09,1,1],
    [-65,15,8.29,9.79,-.19,0],[-85,16,8.77,10.63,.33,0],
    [-126,69,9.31,11.59,π-.04,1],[-146,70,10.24,11.5,π+.18,1,1],
    [-163,80,8.22,9.1,π/2-.05,0],[-131,94,9.39,12.04,π*.56,0],
    [-98,87,9.82,11.04,.42*π,1],[-66,69,10.47,11.9,π-.09,1],
    [-65,91,9.46,11.25,-π*.58,0]
  ];

  for(const [x,z,w,d,a,tall,inn] of plots)place(x,5,z,a,()=>cottage(w,d,tall,inn));
  function stall(color){
    shade(0,.34,8.6,5.61);
    for(const s of [-1,1]){
      box('wood',timber,s*2.2,0,1.38,.16,2.61,.16);
      box('wood',timber,s*2.2,0,-1.38,.16,3.49,.16);
    }
    box('wood',oak,0,.04,.7,4.4,.86,.91);
    box('wood',oak,0,.93,.7,4.66,.13,1.08);
    for(let i=0;i<9;i++){
      const x=(i-4)*.56,c=i%2?ivory:color;
      face('cloth',c,[x-.28,2.46,1.78],[x+.28,2.46,1.78],[x+.28,3.56,-1.67],[x-.28,3.56,-1.67]);
      panel('cloth',c,x,2.27,1.78,.56,.195);
      face('cloth',c,[x-.28,2.28,1.78],[x,2.02,1.78],[x+.28,2.28,1.78]);
    }
    for(let j=0;j<3;j++){
      const x=(j-1)*1.36;
      box('wood',timber,x,1.06,.71,1.24,.19,.83);
      for(let i=0;i<6;i++)round('solid',[0xd45c34,0x93944b,0xdb9331][j],x+.32*(i%3-1),1.2,.54+.32*floor(i/3),.19,.16,.21,6);
    }
  }
  for(const [x,z,a,c] of [[-94,72,1.28,red],[-81,65,0,0x548579],[-80,82,π,0xb16936],[-90,63,-.16,0xa03c45]]){
    place(x,5,z,a,()=>stall(c));
  }
  place(-84,5,74,0,()=>{
    shade(0,0,10);
    round('stone',base,0,-.28,0,3.17,3.17,.55,16);
    round('stone',stone,0,.24,0,2.38,2.38,.72,16);
    round('stone',rim,0,.91,0,2.61,2.61,.18,16);
    round('solid',0x438495,0,1.08,0,2.17,2.17,.023,16);
    round('stone',stone,0,1.05,0,.64,.26,1.31,12);
    round('stone',rim,0,2.34,0,.3,1.12,.54,12);
    round('gold',gold,0,2.86,0,.25,0,.76,8);
  });
  function fence(x1,z1,x2,z2,stoneWall=false){
    line([x1,z1],[x2,z2],length=>{
      const count=Math.ceil(length/2.78);
      // Wall segments replace fence runs. Keep later random details stable.
      if(stoneWall){
        for(let j=0;j<=count;j++)rnd();
        return;
      }
      for(let j=0;j<=count;j++){
        const x=length*(j/count-.5);
        box('wood',oak,x,4.88,0,.18,1.25+.21*rnd(),.18);
        shade(x,0,1.17,1.17,5.028);
      }
      for(const h of [5.51,5.98])box('wood',timber,0,h,0,length,.16,.13);
    });
  }
  for(const segment of [
    [-167,12,-167,42],[-167,43,-159,43],[-148,43,-139,43],
    [-117,13,-117,32,true],[-102,12,-102,27,true],[-101,43,-96,43],
    [-87,45,-80,45,true],[-64,43,-55,43],[-55,43,-55,13],
    [-159,61,-152,61],[-139,61,-132,61],[-120,61,-116,61,true],[-116,61,-116,79],
    [-165,91,-165,101],[-165,101,-143,101],[-118,90,-118,101],[-118,101,-133,101],
    [-103,103,-86,103],[-75,103,-55,103],[-55,103,-55,83],[-55,74,-55,60],
    [-55,60,-61,60],[-90,96,-82,96]
  ])fence(...segment);
  function barrel(x,z,s){
    shade(x,z,s*1.94,s*1.94,5.04);
    round('wood',0xa26e45,x,5,z,s*.38,s*.46,s*.61,12,.58,1,false);
    round('wood',0x986743,x,5+s*.61,z,s*.46,s*.38,s*.6,12,1,.97);
    for(const f of [.11,.56,1.06]){
      const r=s*(.477-.14*Math.abs(f-.58));
      round('solid',iron,x,5+s*f,z,r,r,.078,12,.65,1,false);
    }
  }
  for(const [x,z] of [[-89,43],[-125,44],[-77,34],[-118,69],[-89,82],[-81,69],[-62,79],[-157,63]]){
    barrel(x,z,1.07);barrel(x+.89,z+.28,.85);barrel(x+.84,z-.71,.98);
  }
  for(const {x,z,h,y} of villageTrees())shade(x,z,h*.68,h*.68,y+.03);
  flush('River town');

  function lamp(x,y,z){
    nightLights.source(world([x,y+1.92,z]),4.4,9.4,7.4);
    round('solid',iron,x,y,z,.135,.09,1.46,8);
    round('stone',base,x,y,z,.27,.16,.29,8);
    round('solid',iron,x,y+.265,z,.184,.16,.075,8);
    round('solid',iron,x,y+1.355,z,.113,.194,.103,8);
    round('solid',iron,x,y+.34,z,.148,.13,.057,8);
    for(const f of [.3,.44,1.19,1.32])round('gold',0xb88441,x,y+f,z,.157,.156,.057,10);
    round('gold',gold,x,y+1.43,z,.17,.41,.21,8);
    round('glow',glow,x,y+1.61,z,.33,.31,.61,6);
    round('solid',iron,x,y+2.18,z,.48,.08,.49,6);
    round('solid',iron,x,y+2.15,z,.42,.49,.05,6,.61,1);
    round('gold',0xb17c38,x,y+2.185,z,.48,.48,.021,6);
    round('solid',iron,x,y+2.63,z,.11,.098,.062,8);
    round('solid',iron,x,y+1.565,z,.362,.355,.055,6);
    round('gold',gold,x,y+2.61,z,.088,.014,.26,6);
    round('solid',iron,x,y+1.95,z,.345,.345,.039,6,.8,1,false);
    for(let i=0;i<6;i++)box('solid',iron,x+.31*sin(τ*i/6),y+1.59,z+.31*cos(τ*i/6),.062,.61,.062);
  }
  for(const [x,z] of [[-152,48],[-135,58],[-116,47],[-100,58],[-82,47],[-64,58],[-55,47],[-90,75],[-78,74],[-126,79]]){
    lamp(x,heightAt(x,z)-.02,z);
  }
  flush('Street lanterns');
  function bridge(){
    const deck=x=>5.12+1.13*(1-(x/48)**2),B=4.4;
    for(let j=-3;j<3;j++){
      const center=j*16+8,r=7.07,h=deck(center)-1.6;
      const pt=(i,b=0)=>[center-(r+b)*cos(π*i/18),.27+(h+b)*sin(π*i/18)];
      const uv=([x,y])=>[x+48,y];
      for(let i=0;i<18;i++){
        const a=pt(i),b=pt(i+1),c=[b[0],deck(b[0])],d=[a[0],deck(a[0])];
        const keystone=i===8||i===9,extra=keystone?.87:.69;
        for(const s of [-1,1]){
          const faceAt=(key,color,points,depth)=>{
            if(s<0)points.reverse();
            face(key,color,...points.map(p=>[...p,s*depth]),points.map(uv));
          };
          faceAt('stone',stone,[a,b,c,d],B);
          faceAt('stone',keystone?base:(i%2===0?rim:0xe6d9bf),[a,b,pt(i+1,extra),pt(i,extra)],B+.105);
        }
        face('stone',base,[...b,B],[...a,B],[...a,-B],[...b,-B],null,[.59,.59,.59,.59]);
      }
    }
    for(let j=-3;j<=3;j++){
      const x=j*16,Y=deck(x);
      box('stone',stone,x,-9,0,1.88,Y+8.92,B*2,.34,.95);
      for(const s of [-1,1]){
        round('stone',base,x,-9,s*(B-.21),1.82,1.42,10.25,8,.32,.81);
        round('stone',rim,x,1.2,s*(B-.21),1.45,1.1,.67,8,.71,.95);
        box('stone',base,x,1.67,s*(B-.15),1.56,Y-.69,1.21,.61,1);
        box('stone',stone,x,Y+.91,s*(B-.15),1.64,.18,1.37);
        box('stone',rim,x,Y+1.07,s*(B-.15),1.37,.18,1.19);
        if(j%2)lamp(x,Y+1.24,s*(B-.15));
        else {
          round('stone',stone,x,Y+1.2,s*(B-.15),.55,.32,.49,8);
          round('stone',rim,x,Y+1.68,s*(B-.15),.39,.39,.123,8);
          round('stone',stone,x,Y+1.79,s*(B-.15),.32,.051,.44,8);
        }
        for(const d of [-1,1])box('stone',rim,x+d*.61,Y-.77,s*(B+.39),.19,1.74,.28,.55,.96);
        for(const dy of [-.91,-.76,.87])box('stone',0xe9d8b7,x,Y+dy,s*(B-.15),1.79,.096,1.47);
      }
    }
    const steps=32;
    for(let j=0;j<steps;j++){
      const a=j*96/steps-48,b=(j+1)*96/steps-48;
      const A=deck(a),C=deck(b);
      for(const [z,z2,v,v2] of [[B,3.18,.21,.88],[3.18,-3.18,.88,.88],[-3.18,-B,.88,.21]]){
        face('deck',0xd5c6ad,[a,A,z],[b,C,z],[b,C,z2],[a,A,z2],
          [[a,B-z],[b,B-z],[b,B-z2],[a,B-z2]],[v,v,v2,v2]);
      }
      for(const s of [-1,1]){
        const z=s*(B-.31);
        beam('stone',stone,[a,A+.31,z],[b,C+.31,z],.98,.59);
        beam('stone',base,[a,A+.098,z],[b,C+.098,z],.23,.76);
        beam('stone',0x958c7f,[a,A+.826,z],[b,C+.826,z],.082,.73);
        for(let k=0;k<3;k++){
          const x=a+k+.013,X=x+.974,y=deck(x),u=deck(X);
          beam('stone',k%2?rim:0xe2d7c3,[x,y+.897,z],[X,u+.897,z],.15,.789);
          beam('stone',k%2?stone:0xe6d9be,[x+.016,y+.982,z],[X-.016,u+.982,z],.058,.708);
          beam('stone',stone,[x,y+.036,s*3.53],[X,u+.036,s*3.53],.114,.391);
        }
      }
    }
    flush('Six Arches');
  }
  place(-1,0,53,0,bridge);

  function ruin(){
    shade(0,0,22);
    // Eroded tower stump: connected courses, missing merlons and rubble.
    const n=22,r=7.24;
    for(let j=0;j<n;j++){
      const a=τ*j/n,h=9.6+5.1*sin(a)+3.8*cos(a*3+.78)+rnd()*1.8;
      if(j===0||j===n-1)continue;
      place(0,0,0,a,()=>{
        const W=r*τ/n+.11;
        box('stone',0xc2b9a3,0,-6,r,W,h+6,1.96,.33,.89);
        box('stone',base,0,-5,r+.77,W+.24,6.79,1.24);
        if(h>8.77)lancet(0,h-4.68,r+1.01,.6,2.68,false);
        if(j%3===1)box('stone',base,0,-5,r+1.43,1.32,h*.65+5,1.21);
        for(let i=0;i<3;i++){
          box('stone',i%2===0?stone:rim,(i-1)*.69,h-.23,r+.28,.68,.33+rnd()*.91,.98);
        }
      });
    }
    for(let i=0;i<42;i++){
      const a=rnd()*τ,d=2+rnd()*13;
      const x=sin(a)*d,z=cos(a)*d;
      place(x,heightAt(310+x,145+z)-heightAt(310,145),z,a,()=>{
        box('stone',base,0,-.75,0,.53+rnd()*1.17,.81+rnd()*.71,.82+rnd());
      });
    }
    flush('Broken watchtower');
  }
  place(310,heightAt(310,145),145,0,ruin);

  const mill=new THREE.Group(),wheel=new THREE.Group();
  mill.name='Mill hill'; wheel.name='Sails';
  mill.position.set(170,heightAt(170,-23),-23);
  mill.rotation.y=-.85;
  scene.add(mill);
  parent=mill;
  shade(0,0,20);
  round('stone',base,0,-5,0,6.58,5.1,10,20,.44,.95);
  round('stone',rim,0,4.84,0,5.38,5.22,.43,20);
  round('plaster',ivory,0,5.15,0,5.09,3.31,13,20,.8,.89);
  for(let i=0;i<10;i++)place(0,0,0,τ*i/10+π/20,()=>{
    if(i===0){
      lancet(0,.07,5.85,1.74,3.42,false,true,.27);
      box('stone',rim,0,-.05,6.1,2.31,.17,.66);
      for(const side of sides){
        lantern(side*1.46,2.43,5.41);
        for(let k=0;k<7;k++)box('stone',k%2?stone:rim,side*1.026,k*.32,5.82,.327,.31,.34);
      }
      box('gold',0xc69453,.37,1.21,5.93,.094,.19,.095);
    }
    if(i%2===1){
      for(let j=0;j<3;j++){
        const y=j*3.28+7.32;
        window(0,y,5.08-.14*(y-5.15),.92,1.32,0x5b7871);
      }
    }
    beam('wood',oak,[0,3.59,4.86],[0,6.27,6.53],.28);
    beam('wood',timber,[0,5.2,4.88],[0,6.26,6.13],.156);
    box('wood',oak,0,5.89,6.35,.31,.44,.39);
    box('wood',timber,0,6.32,6.46,.16,1.1,.16);
    box('wood',oak,0,7.43,6.46,.24,.119,.238);
    for(let j=1;j<=5;j++){
      const t=j/6;
      box('wood',0x825339,sin(τ/10)*6.46*t,6.39,6.46*(1-t+t*cos(τ/10)),.077,.96,.077);
    }
    beam('wood',oak,[0,7.39,6.46],[sin(τ/10)*6.46,7.39,cos(τ/10)*6.46],.18);
    beam('wood',oak,[0,6.87,6.46],[sin(τ/10)*6.46,6.87,cos(τ/10)*6.46],.11);
  });
  round('wood',oak,0,6.1,0,6.64,6.64,.34,20);
  round('wood',timber,0,6.25,0,6.7,6.7,.086,20,.6,.93,false);
  round('wood',oak,0,16.79,0,3.59,3.59,.19,20);
  for(let i=0;i<20;i++)place(0,0,0,i*τ/20,()=>{
    beam('wood',timber,[0,16.93,3.44],[0,18.26,4.13],.131);
  });
  round('wood',oak,0,17.73,0,3.58,3.68,.69,20);
  spire(18.45,4.41,4.65,20,0x975239);
  finial(0,23.17,0,1.62);
  beam('wood',oak,[0,16.33,0],[0,16.33,7.81],.95);
  flush('Mill tower');
  mill.add(wheel);wheel.position.set(0,16.33,7.71);
  parent=wheel;
  for(let i=0;i<4;i++)place(0,0,0,0,()=>{
    const a=i*π/2;
    const P=(x,y,z=0)=>[x*cos(a)-y*sin(a),x*sin(a)+y*cos(a),z];
    beam('wood',timber,P(0,0),P(0,13.78),.33);
    beam('wood',oak,P(-2.58,3.77),P(-2.58,13.7),.12);
    beam('wood',oak,P(.52,3.77),P(.52,13.7),.12);
    for(let j=0;j<=13;j++){
      const y=3.8+j*.75;
      beam('wood',oak,P(-2.69,y),P(.65,y),.089);
      if(j===13)break;
      const pale=j===12||j===1?0xbe6341:0xffefcb;
      const sail=(u,v)=>P(-2.53+2.37*u,y+.72*v,.09+.17*sin(π*u)+.027*sin(π*v));
      for(let u=0;u<4;u++){
        const a=u/4,b=a+.25;
        face('cloth',pale,sail(a,0),sail(b,0),sail(b,1),sail(a,1),null,[.87,.92,1,.96]);
      }
    }
  });
  box('wood',oak,0,-.67,0,1.34,1.34,1.32);
  box('gold',gold,0,-.35,.7,.7,.7,.27);
  for(const s of sides){
    box('solid',iron,.52*s,-.74,.72,.127,1.48,.106);
    box('solid',iron,0,.52*s-.065,.72,1.48,.13,.106);
    for(const q of sides)box('gold',gold,.52*s,.52*q-.058,.776,.119,.118,.059);
  }
  flush('Canvas');
  // Match the roofs and footprint of the street and skyline models. The
  // latter leave out the hundreds of small timbers and fittings per house.
  parent=scene;
  borough=true;
  const districts=[];
  const light=(x,y,z,power,radius,halo)=>nightLights.source(world([x,y,z]),power,radius,halo);
  const kit={place,box,beam,panel,face,round,shade,lantern,world,light,lamp,
    lancet,window,gable,flag,detail:true,
    house:(w,d,tall,inn,style)=>{seed=style.seed;cottage(w,d,tall,inn,style);}};
  riverCourt(kit);
  flush('Fountain court');
  beacons(kit,heightAt);
  flush('Channel markers');
  function district(site,isBridge){
    const models=[];
    for(const detail of [true,false]){
      parent=new THREE.Group();
      parent.name=site.name+(detail?' · street level':' · skyline');
      scene.add(parent);
      kit.detail=detail;
      seed=site.seed;
      place(site.x,site.y||0,site.z,site.yaw||0,()=>isBridge?crossing(kit,site):settlement(kit,site));
      flush(site.name);
      models.push(parent);
    }
    districts.push({models,site,isBridge,close:false});
  }
  for(const site of towns)district(site,false);
  for(const span of bridges)district(span,true);
  parent=scene;borough=false;
  // Thin drifting smoke. One point batch serves all of the hearths.
  const wispsPerStack=14,points=chimneys.length*wispsPerStack;
  const smokeGeo=new THREE.BufferGeometry();
  const xyz=new THREE.BufferAttribute(new Float32Array(points*3),3);
  const rgba=new THREE.BufferAttribute(new Float32Array(points*4),4);
  const diameter=new THREE.BufferAttribute(new Float32Array(points),1);
  smokeGeo.setAttribute('position',xyz);
  smokeGeo.setAttribute('color',rgba);
  smokeGeo.setAttribute('diameter',diameter);
  const smokeMaterial=new THREE.PointsMaterial({
    color:0xe3ddce,map:feather(2,1.49),size:2.81,transparent:true,
    depthWrite:false,vertexColors:true,opacity:.18,
  });
  smokeMaterial.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float diameter;\n'+shader.vertexShader.replace('gl_PointSize = size;', 'gl_PointSize = size * diameter;');
  };
  const smoke=new THREE.Points(smokeGeo,smokeMaterial);
  smoke.name='Hearth smoke';
  // Draw after depth-writing transparent pond surfaces in WebGL.
  smoke.renderOrder=6;
  scene.add(smoke);
  function drift(t){
    for(let i=0;i<points;i++){
      const k=floor(i/wispsPerStack);
      const [x,y,z]=chimneys[k],f=(i/wispsPerStack+t*.133+k*.285)%1;
      const w=f*8.37-t*1.17+k*2.4;
      xyz.setXYZ(i,x+7.2*f**1.64+.47*f*sin(w),y+8.5*f,z+2.6*f*f+.44*sin(.86*w)*f);
      rgba.setXYZW(i,1,1,1,(1-f*f)*min(1,f*13));
      diameter.setX(i,.43+f*2.13);
    }
    xyz.needsUpdate=rgba.needsUpdate=diameter.needsUpdate=true;
  }
  for(const k of ['stone','paving','deck','wood','plaster','slate','tile','floor','gold','cloth'])lightField(materials[k]);
  const lampsUpdate=nightLights.finish();
  function update(timeSeconds,night=0,camera,quality=1){
    const pos=camera?.position;
    if(pos)for(const d of districts){
      const {models,site,isBridge}=d;
      const radius=isBridge?site.length*.5:38;
      const distance=Math.hypot(pos.x-site.x,pos.z-site.z,pos.y-(site.y||5))-radius;
      d.close=distance<[142,219,275][quality]+(d.close?12:0);
      models[0].visible=d.close;
      models[1].visible=!d.close;
    }
    afterDark.value=night;
    lampsUpdate(timeSeconds,night);
    materials.glow.emissiveIntensity=THREE.MathUtils.lerp(.14,2.64+.052*sin(timeSeconds*9.13),night);
    smokeMaterial.opacity=THREE.MathUtils.lerp(.18,.039,night);
    wheel.rotation.z=timeSeconds*.247+.64;
    animateFlags(timeSeconds);
    drift(timeSeconds);
  }
  update(0);
  return {update,ready:Promise.all(wait),wood:materials.wood,windowSeats};
}
