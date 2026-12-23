import * as T from 'three';

// Wheat carries a dense upright ear. The softer silver barley heads droop,
// with fans of long awns. Both bend with the existing riverbank grass.
const {sin,cos,PI,hypot}=Math;
function stalks(barley,edge,random,mat){
  const positions=[],normals=[],colors=[],indices=[],fine=[],stems=[];
  const tint=(color,t)=>color.map(x=>x*t);
  const straw=barley?[.365,.39,.16]:[.544,.32,.061];
  const ripe=barley?[.74,.706,.404]:[.857,.482,.079];
  const pale=barley?[.97,.896,.671]:[.996,.745,.247];
  const husk=barley?[.52,.509,.237]:[.678,.371,.053];
  const count=edge?5:6;
  const point=(p,c,nx,nz)=>{
    positions.push(...p);normals.push(nx,.84,nz);colors.push(...c);stems.push(...p);
    return positions.length/3-1;
  };
  for(let i=0;i<count;i++){
    const a=2.39996*i+random()*.52,dx=sin(a),dz=cos(a),contrast=.8+random()*.24;
    const rootX=(random()-.5)*.23,rootZ=(random()-.5)*(edge?.47:.58);
    const h=(barley?.74:.71)+.193*random();
    const lean=.053+random()*.139;
    function pos(y,forward,side){
      return [rootX+dx*forward+dz*side,y,rootZ+dz*forward-dx*side];
    }
    function strip(rings){
      let prev;
      for(const [y,r,w,c] of rings){
        const index=point(pos(y,r,-w),tint(c,contrast),dx*.3-dz*.39,dz*.3+dx*.39);
        point(pos(y,r,w),tint(c,contrast*1.07),dx*.3+dz*.39,dz*.3-dx*.39);
        if(prev!==undefined)indices.push(prev,prev+1,index,prev+1,index,index+1);
        prev=index;
      }
    }
    strip([[-.18,.002,.019,[.089,.063,.012]],[h*.59,lean*.31,.012,straw],[h,lean,.0065,ripe]]);
    // Slender curled flag leaves, with highlights at the folds.
    for(let j=0;j<(edge?2:1);j++){
      const y=h*(j?.37:.59),sgn=j?-1:1,base=lean*(j?.2:.31);
      const q=point(pos(y,base,0),tint(straw,.69),dx,dz);
      point(pos(y+.14,base+sgn*.089,-.017),straw,dx-dz,dz+dx);
      point(pos(y+.124,base+sgn*.113,.017),tint(straw,1.15),dx+dz,dz-dx);
      point(pos(y+.19,base+sgn*.196,.018),tint(ripe,.81),dx,dz);
      point(pos(y+.15,base+sgn*.27,.041),ripe,dx,dz);
      indices.push(q,q+1,q+2,q+1,q+2,q+3,q+3,q+2,q+4);
    }
    const length=.141+random()*.056,curve=barley?.124:.027;
    const ear=(t,offset=0)=>pos(h+length*t-(barley?.085:.02)*t*t,lean+curve*t*t+.028*t,offset);
    const root=point(ear(0),husk,dx,dz);
    point(ear(.32,-.023),husk,-dz,dx);
    point(ear(.48,.021),tint(ripe,contrast),dz,-dx);
    point(ear(.74,-.016),ripe,-dz,dx);
    point(ear(1),pale,dx,dz);
    indices.push(root,root+1,root+2,root+1,root+2,root+3,root+3,root+2,root+4);
    // Split husks and individual whiskers along paths in the lower crofts.
    if(edge){
      for(let k=0;k<8;k++){
        const t=.075+k*.1,s=k%2?1:-1,reach=.023*(1-.22*t);
        const u=point(ear(t),husk,-dx,-dz);
        point(ear(t+.1,reach*s),ripe,s*dz,-s*dx);
        point(ear(t+.25,reach*s*.91),pale,s*dz,-s*dx);
        point(ear(t+.195,-reach*s*.39),tint(ripe,1.16),dx,dz);
        for(let j=u+1;j<u+4;j++)stems.copyWithin(3*j,3*u,3*u+3);
        fine.push(u,u+1,u+2,u,u+2,u+3);
      }
    }
    const awns=barley?(edge?9:4):(edge?4:1);
    for(let k=0;k<awns;k++){
      const t=(k+.4)/awns,a=.21+t*.77,offset=(k%2?1:-1)*.018*(1-t*.56);
      const p=point(ear(a,offset-.0038),ripe,dx,dz);
      point(ear(a,offset+.0038),pale,dx,dz);
      const f=barley?.105+.062*random():.017+.033*random();
      point(pos(ear(a)[1]+(barley?.046+.068*(1-t):.062),lean+curve*a*a+.028*a+f,offset*2.88),pale,dx,dz);
      if(k%3===0)indices.push(p,p+1,p+2);
      else{
        stems.copyWithin(3*(p+1),3*p,3*p+3);
        stems.copyWithin(3*(p+2),3*p,3*p+3);
        fine.push(p,p+1,p+2);
      }
    }
  }
  const geom=new T.BufferGeometry();
  for(const [name,array] of [['position',positions],['normal',normals],['color',colors]])geom.setAttribute(name,new T.Float32BufferAttribute(array,3));
  geom.setIndex(indices);
  return {geom,mat,fine,stems,name:barley?'Silver barley':'Bread wheat'};
}

export function grainPlots(land,sector,mat){
  let seed=75407;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const offset=s=>(random()-.5)*s;
  const wheat=stalks(false,false,random,mat),barley=stalks(true,false,random,mat);
  const lowWheat=stalks(false,true,random,mat),lowBarley=stalks(true,true,random,mat);
  function sow(roots,x,z,angle,row,scale){
    const {y,tint,grass}=land.surfaceAt(x,z);
    if(grass<.45||tint<.741||land.trailAt(x,z)>.05||hypot(x-170,z+23)<12.5)return;
    const growth=.948+.037*sin(x*.28+z*.21)+.022*sin(x*.073-z*.391);
    const color=.86+.046*cos(row*.91)+.033*sin(x*.24+z*.37)+offset(.144);
    roots.push([x,y-.019,z,scale*(growth+offset(.194)),angle+offset(.56)+(random()>.5?PI:0),color]);
  }
  // Small westerly parcels. A headland running toward the mill divides two
  // grain varieties. Keep a crossing to the gateway in the dry stone wall.
  const north=[],south=[];
  for(let row=0;row<77;row++)for(let i=0;i<82;i++){
    const x=121+i*.569+offset(.157);
    const lane=-23.36+.22*sin(x*.23);
    const z=-58+row*.651+offset(.151)+.107*sin(x*.234);
    const v=-(x-213)*.34+(z+53)*.94;
    const wall=-18+.359*(x-129);
    if(v<20||z>wall-1.21||x>163.1)continue;
    if(Math.abs(z-lane)<1.06||z>lane&&Math.abs(x-145)<1.15)continue;
    if(i%26===25&&z<-33)continue;
    sow(z>lane?south:north,x,z,PI*.5,row,1);
  }
  sector(north,lowWheat);sector(south,lowBarley);
  // Long strips follow the existing field angle on the hills. Uncut rows
  // are separated by headlands and thinner wheel tracks in the central plot.
  const beds=[
    [-72,-14,-54,18,false],[-12,28,-54,-17,true],[30,68,-54,-17,false],
    [-12,28,-15,17,false],[30,68,-15,17,true],
    [-72,12,20,51,false],[14,68,20,51,false]
  ];
  for(const [u0,u1,v0,v1,silver] of beds){
    for(let start=u0;start<u1;start+=26){
      const roots=[];
      for(let j=0;v0+j*.724<v1;j++)for(let i=0;i<36;i++){
        const u=start+(i+.5)*26/36+offset(.163),v=v0+j*.724+offset(.183);
        if(u>=u1||v>=20&&213+.94*u-.34*v<=163.1)continue;
        if(j%24===9||j%24===12)continue;
        const x=213+.94*u-.34*v,z=-53+.34*u+.94*v;
        sow(roots,x,z,1.224,j,silver?.97:1);
      }
      sector(roots,silver?barley:wheat);
    }
  }
}
