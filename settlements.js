import {market} from './market.js';
import {farmyard} from './farmyards.js';

const {cos,sin,PI}=Math,half=PI/2,signs=[-1,1];
const stone=0xddd2bc,trim=0xffe7c0,wood=0x73432b,dark=0x382320,brass=0xf0b759;
const palettes={
  wool:[0x496480,0x854735,0xdad1a2,0x4d7053,0x892b46],
  fish:[0x497571,0x435671,0xf7e0b3,0x356476,0x196a80],
  wine:[0xc06039,0x8f3e34,0xffde98,0x703035,0xa62639],
  timber:[0x7b4531,0x497571,0xe4c497,0x526244,0x386441],
  grain:[0xa34a2f,0xc06039,0xffe7b8,0x956037,0xc9902e],
  guild:[0x435671,0x98452a,0xf5dfc6,0x344668,0x243e80],
  iron:[0x435671,0x496480,0xe4d6ca,0x703828,0xa73634]
};

// Flush paving, a border of differently cut flags, and a warm stone
// apron around the well. The four routes through a square stay open.
function court(kit,r,accent){
  const {box,round,place,detail}=kit;
  box('paving',0xdacbb5,0,-.21,0,2*r,.21,2*r,.55,.92);
  if(!detail)return;
  for(let i=0;i<4;i++)place(0,0,0,i*half,()=>{
    const n=Math.round((2*r-.38)/.89),w=(2*r-.38)/n;
    for(let j=0;j<n;j++){
      const x=-r+w*(j+.5);
      box('stone',j%3===0?trim:stone,x,-.046,r-.19,w-.018,.072,.362);
    }
    for(const s of signs)box('stone',accent,2.91*s,-.07,(r+3)*.5,.174,.079,r-3);
  });
  round('stone',0xcebea4,0,0,0,2.68,2.65,.035,24);
  round('paving',0xe8dabe,0,.031,0,2.41,2.41,.015,24);
}

function belfry(kit,theme,roof,accent,tall){
  const {place,beam,box,round,face,panel,lancet,flag,detail,shade}=kit;
  const h=tall?11.7:8.2,r=tall?2.65:2.23,b=h+2.73;
  box('stone',stone,0,-1,0,r*2,h+1,r*2,.44,.96);
  box('stone',trim,0,h-.45,0,2*r+.65,.52,2*r+.65);
  const lantern=theme==='fish'||theme==='guild';
  const tip=b+(lantern?2.65:tall?7.4:4.6);
  for(let j=0;j<4;j++)place(0,0,0,j*half,()=>{
    const q=r+.66;
    box('wood',wood,r-.24,h,r-.24,.38,2.74,.38);
    face('tile',roof,[-q,b,q],[q,b,q],[0,tip,0]);
    beam('wood',wood,[q,b,q],[0,tip,0],.138);
    box('wood',wood,0,b-.25,r-.09,2*r+.36,.32,.43);
    if(!detail)return;
    for(const s of signs){
      beam('wood',wood,[s*(r-.26),h+1.25,r-.18],[s*(r-1.25),b-.12,r-.18],.17);
      box('stone',trim,s*(r-.24),.08,r,.44,h-.5,.31);
      for(let i=0;i<7;i++)box('stone',i%2?trim:stone,s*(r-.26),.38+i*(h-.65)/7,r+.025,.59,.32,.38);
    }
    if(!j)lancet(0,.05,r+.038,1.65,3.06,false,true,.24);
    else lancet(0,1.5,r+.039,.88,1.84,true);
    lancet(0,h-3.63,r+.036,1.18,2.42,true,.0,.19);
    box('wood',wood,0,h+.94,r-.16,2*r-.43,.14,.16);
    for(let i=-3;i<=3;i++)box('wood',wood,i*(r-.36)/4,h+.05,r-.16,.077,.92,.081);
    for(const s of signs)panel('cloth',accent,s*(r-.77),h-3.71,r+.23,.54,3.19);
  });
  if(lantern){
    round('glow',0xffcd79,0,h+.58,0,.61,.58,1.61,8);
    if(detail)kit.light(0,h+1.5,0,3.7,7,8);
  }else{
    round('gold',brass,0,h+.74,0,.94,.61,.44,16);
    round('gold',0xbb8239,0,h+1.18,0,.6,.38,1.06,12);
    round('wood',wood,0,h+2.2,0,.12,.12,.6,8);
    round('solid',dark,0,h+.54,0,.12,.14,.24,8);
  }
  if(detail){
    shade(0,0,10);
    round('gold',brass,0,tip-.41,0,.19,.06,2.55,8);
    flag(0,tip+2.06,0,2.61);
  }
}

// A hanging, double-sided guild sign, an iron bracket and an emblem.
function tradeSign(kit,accent,theme){
  const {beam,place,box,panel,face,round}=kit;
  box('wood',wood,0,3.16,.54,.138,.148,1.48);
  beam('solid',dark,[0,3.58,.05],[0,3.24,1.11],.056);
  for(const z of [.46,1.06])box('solid',dark,0,2.77,z,.034,.4,.034);
  place(0,0,.76,half,()=>{
    box('wood',wood,0,1.96,0,.98,.89,.14);
    for(const s of signs)place(0,0,0,s<0?PI:0,()=>{
      panel('cloth',accent,0,2.035,.079,.853,.733);
      const emblem=[[0,.27],[.29,.0],[0,-.27],[-.29,0]];
      face('gold',brass,...emblem.reverse().map(([x,y])=>[x,2.4+y,.092]));
      panel('wood',wood,0,2.28,.107,.066,.249);
      if(theme==='guild')panel('wood',wood,0,2.372,.115,.251,.058);
    });
  });
}

function planting(town){
  return town.size==='small'?[[14.75,13.8,7.6],[-14.4,3.55,7.18]]:
    [[19.4,19.25,10.85],[-19.1,-19.35,9.76],[-19.64,19.4,10.23]];
}

export function streetTrees(towns,land){
  for(const t of towns){
    const c=cos(t.yaw),s=sin(t.yaw);
    for(const [i,[u,v,h]] of planting(t).entries()){
      const x=t.x+c*u+s*v,z=t.z+c*v-s*u,seed=(t.seed*.0781+i*.513)%1;
      land.trees.push({x,z,y:land.heightAt(x,z),h:h*(.94+seed*.17),seed,type:seed>.78?'gold':'oak'});
    }
  }
}

function fingerpost(kit,accent){
  const {box,round,place,face}=kit;
  box('wood',wood,0,-.19,0,.185,3.28,.185);
  round('solid',dark,0,3.08,0,.19,.026,.22,4);
  for(const [a,y] of [[0,2.65],[half,2.21]]){
    place(0,y,0,a,()=>{
      box('wood',wood,.48,0,.143,1.36,.34,.092);
      for(const s of signs){
        face('wood',wood,[1.16,0,.143+s*.046],[1.43,.17,.143+s*.046],[1.16,.34,.143+s*.046]);
        box('solid',accent,.13,0,.143+s*.053,.32,.336,.018);
        round('solid',brass,.13,.108,.143+s*.072,.07,.07,.12,4);
        for(let j=0;j<3;j++)box('solid',trim,.49+.21*j,.09,.143+s*.053,.123,.146,.014);
      }
    });
  }
  kit.shade(0,0,1.74);
}

export function settlement(kit,town){
  const {place,house,lamp,box,detail}=kit;
  const {seed,theme}=town,small=town.size==='small',pal=palettes[theme];
  const [roof,,wall,shutter,accent]=pal;
  const r=small?8.27:10.58;
  for(const [x,z,h] of planting(town))kit.shade(x,z,h*.69);
  place(0,.045,0,0,()=>{
    court(kit,r,0x957963);
    market(kit,town);
  });
  // Each type has its own roof palette, trade and mix of storeys.
  const plans=small?[
    [-7.17,-14.13,0,6.45,6.64,1], [7.13,-14.39,0,6.39,6.91,0],
    [14.6,-6.53,-half,6.16,6.85,0], [7.16,14.39,PI,6.47,6.68,0]
  ]:[
    [-8.56,-18.42,0,8.72,9.03,1], [8.44,-18.31,0,8.19,8.85,0],
    [18.82,-8.59,-half,8.12,9.38,0], [18.3,8.32,-half,7.94,8.21,0],
    [-18.45,8.49,half,8.21,8.48,0], [-8.78,18.73,PI,8.64,8.94,0],
    [8.53,18.32,PI,8.67,8.07,0]
  ];
  plans.forEach(([x,z,angle,w,d,inn],i)=>{
    const a=seed+i*277;
    const tall=inn||((i+seed)%3===0)||(!small&&theme==='guild'&&i%2);
    const style={seed:a,detail,tile:pal[(a%5)<2?1:0],wall:i%3?wall:0xffe7bd,shutter};
    place(x,0,z,angle+.049*sin(a),()=>{
      house(w,d,tall,!!inn,style);
      if(detail&&!inn&&i%2)place(-w*.37,0,d/2+.064,0,()=>tradeSign(kit,accent,theme));
    });
  });
  if(small){
    place(-10.36,0,13.64,PI,()=>farmyard(kit,town));
    place(-14.67,0,-6.43,half,()=>belfry(kit,theme,roof,accent,false));
  }else{
    place(-18.94,0,-9.46,half,()=>farmyard(kit,town));
    place(18.91,0,-18.9,-half,()=>belfry(kit,theme,roof,accent,true));
    // Dry stone back garden walls leave four wide approaches.
    for(const s of signs)place(0,0,0,s>0?0:PI,()=>{
      for(const k of signs){
        box('stone',0xc9b8a2,k*14,-.32,24.18,18.8,1.24,.52);
        box('stone',trim,k*14,.915,24.18,18.97,.129,.61);
        if(detail)for(let j=0;j<5;j++)box('stone',stone,k*(4.7+4.64*j),-.15,24.19,.71,1.48,.75);
      }
    });
  }
  if(detail){
    place(3.68,0,small?17.58:21.85,0,()=>fingerpost(kit,accent));
    for(const s of signs){
      lamp(s*3.57,0,s*(r+.85));
      lamp(-s*3.57,0,s*(r+.85));
    }
    kit.light(0,2,0,2,9,0);
    // Wrought-iron hoist over the well carries the evening light.
    kit.light(0,2.53,1.06,1.1,4.7,1.7);
  }
}

// The old river settlement already has a fountain and four market stalls.
// Retain those, and define their shared square with banded limestone paving.
export function riverCourt(kit){
  kit.place(-177,5,33,0,()=>farmyard(kit,{seed:5487,theme:'guild'}));
  kit.place(-84,5.008,74,0,()=>{
    kit.box('paving',0xd9cbb4,0,-.2,0,20.4,.201,17.62);
    for(const s of signs){
      kit.box('stone',trim,s*10,-.15,0,.39,.17,17.63);
      kit.box('stone',trim,0,-.15,s*8.62,19.61,.17,.34);
    }
    kit.round('stone',stone,0,.003,0,3.84,3.78,.04,24);
  });
}

export function beacons(kit,heightAt){
  const {place,box,round,beam,light}=kit;
  for(const [x,z] of [[-735,-765],[1146.25,-373.75],[-726.25,-758.75],[732.5,-677.5],[-445,-842.5],[-137.5,-918.75],[-497.5,-1146.25]]){
    place(x,heightAt(x,z),z,0,()=>{
      round('stone',stone,0,-3.4,0,1.43,.7,4.13,8);
      round('wood',wood,0,.66,0,.24,.17,3.41,8);
      round('solid',dark,0,3.97,0,.48,.55,.19,8);
      round('glow',0xffc366,0,4.16,0,.39,.39,.8,8);
      round('solid',dark,0,4.95,0,.57,.05,.52,8);
      for(let j=0;j<6;j++)box('solid',dark,.39*sin(j*PI/3),4.01,.39*cos(j*PI/3),.056,1,.056);
      for(const s of signs)beam('wood',wood,[0,3.06,0],[.48*s,4,0],.093);
      light(0,4.54,0,3.4,7.2,8.4);
    });
  }
}
