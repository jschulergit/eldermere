// One fixed world-space atlas for natural vegetation. Density and species
// stay put as the camera travels and the day clock advances. Five normalized
// bytes per cell use 1.26 MiB across the whole 2,560 m island.
const step=5,half=1280,n=2*half/step+1,area=n*n,stride=5;
const unit=v=>Math.max(0,Math.min(1,v));
function smooth(v){
  const t=unit(v);
  return t*t*(3-2*t);
}

// Two chamfer passes give distance in metres to the nearest submerged
// terrain, including river branches and the lake. Only the first 75 m
// influence growth. A clifftop is close to water but can still be dry.
function waterDistance(h){
  const d=new Float32Array(area),diagonal=step*Math.SQRT2;
  for(let i=0;i<area;i++)d[i]=h[i]<=0?0:75;
  for(const s of [1,-1]){
    for(let z=0;z<n;z++)for(let x=0;x<n;x++){
      const i=s>0?z*n+x:area-1-z*n-x;
      if(d[i]===0)continue;
      if(x)d[i]=Math.min(d[i],d[i-s]+step);
      if(z){
        d[i]=Math.min(d[i],d[i-s*n]+step);
        if(x)d[i]=Math.min(d[i],d[i-s*(n+1)]+diagonal);
        if(x<n-1)d[i]=Math.min(d[i],d[i-s*(n-1)]+diagonal);
      }
    }
  }
  return d;
}

// Sample the orbit from daylight.js at morning, noon and afternoon. The
// upward component weights each sample by the sunlight on flat ground.
const sky=[7,9.5,12,14.5,17].map(hour=>{
  const t=hour-12,c=Math.cos(t*Math.PI/12);
  const elevation=c*(.766+.259*c*c),azimuth=-t*(.376+.001*t*t);
  const east=Math.sin(azimuth),south=Math.cos(azimuth);
  const taps=[2,5,11,23,47,91].map(r=>{
    const dx=Math.round(east*r),dz=Math.round(south*r);
    const distance=step*Math.hypot(dx,dz);
    return {dx,dz,offset:dx+n*dz,rise:Math.tan(elevation)*distance,soft:1/(1+.12*distance)};
  });
  return {x:east*Math.cos(elevation),y:Math.sin(elevation),z:south*Math.cos(elevation),taps};
});
const irradiance=.71/sky.reduce((sum,v)=>sum+v.y,0);
function exposure(h,x,z,i,gx,gz){
  let total=0;
  for(const ray of sky){
    const cosine=ray.y-gx*ray.x-gz*ray.z;
    if(cosine<=0)continue;
    let visibility=1;
    for(const tap of ray.taps){
      if(x+tap.dx<0||x+tap.dx>=n||z+tap.dz<0||z+tap.dz>=n)break;
      const gap=h[i]+tap.rise-h[i+tap.offset];
      visibility=Math.min(visibility,unit(.5+gap*tap.soft));
      if(visibility===0)break;
    }
    total+=cosine*visibility;
  }
  return unit(.16+irradiance*total/Math.sqrt(1+gx*gx+gz*gz));
}

function habitats(land){
  const h=new Float32Array(area),table=new Uint8ClampedArray(stride*area);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++)h[j*n+i]=land.heightAt(i*step-half,j*step-half);
  const distance=waterDistance(h);
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const i=z*n+x,k=i*stride,y=h[i];
    if(y<0||x===0||z===0||x===n-1||z===n-1){
      table[k]=table[k+2]=255;
      table[k+1]=222;
      continue;
    }
    const gx=(h[i+1]-h[i-1])/(2*step),gz=(h[i+n]-h[i-n])/(2*step);
    const slope=unit(Math.sqrt(gx*gx+gz*gz)),altitude=unit(y/150);
    const sun=exposure(h,x,z,i,gx,gz),water=1-smooth((distance[i]-3)/72);
    // Terrain convergence on a 20 m radius estimates where runoff collects.
    // Exposed ridges drain rapidly. Vertical separation limits capillary water.
    const r=Math.min(4,x,z,n-1-x,n-1-z);
    const basin=((h[i-r]+h[i+r]+h[i-r*n]+h[i+r*n])*.25-y);
    const drainage=basin/(2+Math.abs(basin));
    const moisture=.37+.25*drainage-.23*slope-.08*altitude+.31*(.87-sun)+.61*water*(1-smooth(y/24));
    table[k]=moisture*255;
    table[k+1]=sun*255;
    table[k+2]=water*255;
    table[k+3]=slope*255;
    table[k+4]=altitude*255;
  }
  return table;
}

function sampler(table){
  // Interpolation avoids grid boundaries in patches of low-growing plants.
  function read(p,u,v){
    const q=p+stride*n;
    const top=table[p]+u*(table[p+stride]-table[p]);
    const bottom=table[q]+u*(table[q+stride]-table[q]);
    return (top+v*(bottom-top))/255;
  }
  return function sample(x,z,out={}){
    const u=Math.max(0,Math.min(n-1,(x+half)/step));
    const v=Math.max(0,Math.min(n-1,(z+half)/step));
    const i=Math.min(n-2,u|0),j=Math.min(n-2,v|0),s=u-i,t=v-j;
    const p=(i+j*n)*stride;
    out.moisture=read(p,s,t);out.sun=read(p+1,s,t);out.water=read(p+2,s,t);
    out.slope=read(p+3,s,t);out.altitude=read(p+4,s,t);
    return out;
  };
}

// Preserve the original gaps for trails, structures and the forest floor's
// baked contact shadows. Recruitment and growth vary at the viable sites.
// Protect the valley and the named ground-level views, then blend out.
function grow(trees,sample){
  const site={};
  for(const tree of trees){
    const {x,z,seed}=tree;
    const blend=smooth(Math.min((Math.hypot(x,z)-225)/70,
      (Math.hypot(x-310,z-145)-48)/40,(Math.hypot(x-309,z+390)-38)/40,
      (Math.hypot(x-198,z-918)-38)/40,(Math.hypot(x-36,z+316)-38)/40));
    if(blend===0)continue;
    const {moisture,sun,water,slope,altitude}=sample(x,z,site);
    // Thin soils on exposed high ground favour pine. Gold-leaved trees
    // favour sunlit breaks in the wetter broadleaf stands.
    const heath=smooth((altitude-.22)/.50);
    const pine=unit(.04+.85*heath+.32*slope+.24*(.42-moisture)-.20*water);
    const gold=unit(.25*sun+.13*moisture-.17*heath-.06);
    const original=tree.type;
    if(seed*167.31%1<blend*.54){
      const draw=seed*371.79%1;
      tree.type=draw<pine?'pine':draw<pine+(1-pine)*gold?'gold':'oak';
    }
    const growth=.24*(moisture-.34)+.13*(sun-.71)-.075*slope-.093*heath;
    const heightChange=original===tree.type?0:tree.type==='pine'?2.5:original==='pine'?-2.5:0;
    tree.h=Math.min(27,Math.max(5.6,tree.h*(1+blend*growth)+heightChange));
  }
}

// Average canopy shadows fan out east and west as the sun crosses the sky.
// The shaded woodland floor loses less water to evaporation.
function understory(trees,table){
  const shade=new Float32Array(area);
  for(const {x,z,h,type} of trees){
    const radius=(2+h*(type==='pine'?.235:.355))/step;
    const u=(x+half)/step,v=(z+half-.18*h)/step;
    const rx=1.56*radius,rz=1.17*radius;
    for(let j=Math.max(0,Math.ceil(v-rz));j<n&&j<=v+rz;j++){
      const f=1-((j-v)/rz)**2;
      for(let i=Math.max(0,Math.ceil(u-rx));i<n&&i<=u+rx;i++){
        const cover=f-((i-u)/rx)**2;
        if(cover>0)shade[i+j*n]+=cover*cover;
      }
    }
  }
  for(let i=0;i<area;i++){
    if(!shade[i])continue;
    const k=i*stride,blocked=(table[k+1]-24)*(1-1/(1+2.5*shade[i]));
    table[k+1]-=blocked;
    table[k]+=.32*blocked;
  }
}

// Grow the base woodland once, before adding village trees and thickets.
const grown=new WeakMap();
export function createEcology(land){
  if(grown.has(land))return grown.get(land);
  const atlas=habitats(land),sample=sampler(atlas);
  grow(land.trees,sample);
  understory(land.trees,atlas);
  const ecology={sample};
  grown.set(land,ecology);
  return ecology;
}
