// The baker and the cache-miss path share this parameterization. Pigments
// stay in their scan colour space through blending. Linearize once, before
// applying the directional light. Slopes use a tangent frame on the hillside.
export const soilWGSL=`
struct Soil {
  pigment:vec4f, // albedo and roughness
  detail:vec4f   // tangent-space slope, occlusion, surface water
}
fn colourScan(layer:i32,uv:vec2f,lod:f32)->vec3f{
  return textureSampleLevel(pigments,repeating,uv,layer,lod).rgb;
}
fn normalScan(layer:i32,uv:vec2f,lod:f32)->vec2f{
  return textureSampleLevel(grain,repeating,uv,layer,lod).rg-.5;
}
// Reconstruct slopes before blending. The gravel scan's mean XY
// vector is off-centre. Leaving that tilt in would light every road
// from the same side. The top of a source image faces negative Z.
fn earthSlope(scan:vec3f,layer:i32)->vec2f{
  let centre=select(vec2f(.5),vec2f(.472,.486),layer==2);
  return (scan.rg-centre)*vec2f(2.,-2.)/max(.60,2.*scan.b-1.);
}
fn soilScan(uv:vec2f,offset:vec2f,lod:f32)->vec3f{
  let level=clamp(lod+.68,0.,7.);
  let pad=.6*exp2(ceil(level))/2048.;
  let u=offset+.5*clamp(fract(uv),vec2f(pad),vec2f(1.-pad));
  return textureSampleLevel(strata,clamped,u,level).rgb;
}
fn rockScan(id:i32,p:vec3f,w:vec3f,lod:f32)->vec3f{
  return colourScan(id,p.zy,lod)*w.x+colourScan(id,p.xz,lod)*w.y+colourScan(id,p.xy,lod)*w.z;
}
fn stoneNormal(id:i32,p:vec3f,w:vec3f,lod:f32)->vec3f{
  let a=normalScan(id,p.zy,lod);
  let b=normalScan(id,p.xz,lod);
  let c=normalScan(id,p.xy,lod);
  return vec3f(0.,-a.y,a.x)*w.x+vec3f(b.x,0.,-b.y)*w.y+vec3f(c.x,-c.y,0.)*w.z;
}
fn earthTangent(n:vec3f)->vec3f{return normalize(vec3f(max(.005,n.y),-n.x,0.));}
fn materialAt(p:vec2f,texel:f32)->Soil{
  let h=survey(p);
  let uv=earthUV(p);
  let n=hillside(p);
  let slope=textureSampleLevel(gradient,clamped,uv,0.);
  let cv=textureSampleLevel(biome,clamped,uv,0.);
  let lod=log2(max(.001,1280.*texel));
  let broadUV=p*.062+sin(p.yx*.11)*.038;
  let broad=colourScan(3,broadUV,lod-4.);
  let fine=colourScan(0,p*.37,lod-1.434);
  let gravel=colourScan(2,p*.24,lod-2.059);
  let contrast=(broad.g-.38)*.35+(fine.g-.51)*.43;
  let tint=clamp(slope.b+contrast*.58,0.,1.);
  let rock=smoothstep(.05,.94,slope.a+contrast*1.24);
  let sand=1.-smoothstep(.35,2.58,h.x+contrast*3.);
  let road=smoothstep(.29,.53,cv.a+contrast*.36);
  let path=max(smoothstep(.07,.85,cv.b+contrast*.84),road);
  var leaf=mix(vec3f(.28,.37,.165),vec3f(.475,.515,.197),min(tint*2.,1.));
  leaf=mix(leaf,vec3f(.72,.585,.265),max(tint*2.-1.,0.));
  leaf*=clamp(fine.g*1.09+broad.g*.9+.093,.5,1.6);
  leaf+=vec3f(.113,.062,.004)*cv.g;
  let coast=colourScan(4,p*.059,lod-4.083);
  let beach=(gravel*vec3f(1.,1.,.91)+coast*.66)*mix(.6,1.19,smoothstep(.06,1.14,h.x));
  let edge=abs(cv.a-.786+.027*(fine.g-.41));
  let rut=(1.-smoothstep(.017,.072,edge))*road;
  let crown=smoothstep(.865,.98,cv.a)*smoothstep(.41,.64,broad.g);
  var travel=gravel*vec3f(1.39,1.15,.89)+vec3f(.084,.064,.04)+contrast*.19;
  travel=mix(travel,leaf,.45*crown)*(1.-.185*rut);
  let trail=mix(gravel*vec3f(1.26,1.14,.94)+broad*.25,travel,road);
  let silt=smoothstep(.24,.98,h.y+.87*contrast);
  let marsh=gravel*vec3f(1.03,.88,.71)+broad*vec3f(.25,.24,.12);
  let packed=max(path,silt);
  let bare=max(sand,packed);
  let bn=earthSlope(textureSampleLevel(grain,repeating,p*.37,0,lod-1.434).rgb,0);
  let pn=earthSlope(textureSampleLevel(grain,repeating,p*.24,2,lod-2.059).rgb,2);
  let rn=earthSlope(textureSampleLevel(grain,repeating,broadUV,3,lod-4.).rgb,3);
  let grassyCrown=max(sand,packed*(1.-.45*crown*road));
  let nn=mix(bn*.43+rn*.39,pn*.58*(1.-.22*rut),grassyCrown);
  var detail=vec3f(nn.x,0.,nn.y);
  var base=mix(leaf,beach,sand);
  let close=1.-smoothstep(.022,.16,texel);
  let pos=vec3f(p.x,h.x,p.y);
  var weight=pow(abs(n),vec3f(5.));
  weight/=max(1e-4,dot(weight,vec3f(1.)));
  if(rock>.001){
    let uplift=vec3f(p.x,h.x+p.x*.32+sin(p.y*.037)*5.,p.y)*vec3f(.014,.031,.014);
    let walls=rockScan(1,pos*.081,weight,lod-3.626)*1.04;
    let layers=rockScan(4,uplift,weight,lod-5.);
    let sediment=rockScan(1,pos*.008,weight,lod-6.965).g;
    var cliff=walls*vec3f(1.,1.075,1.15)+.46*layers;
    cliff=cliff*(.6+gravel.g*.37+sediment*1.22)+vec3f(.028);
    let snow=smoothstep(190.,236.,h.x+104.*(n.y-.63)+contrast*84.+(slope.b-.5)*72.+(sediment-.26)*128.);
    cliff=mix(cliff,vec3f(.93,.945,1.)*(.81+.4*gravel.g),snow);
    base=mix(base,cliff,rock);
    let cliffSlope=stoneNormal(1,pos*.081,weight,lod-3.626)*1.65+
      stoneNormal(4,uplift,weight,lod-5.)+stoneNormal(1,pos*.008,weight,lod-6.965)*.88;
    detail=mix(detail,cliffSlope,rock*(1.-packed));
  }
  var albedo=mix(mix(base,trail,path),marsh*(1.-.38*h.y),silt);
  var ao=1.;
  var rough=.9;
  let wet=max(h.y,1.-smoothstep(.16,1.08,h.x+contrast*.72));
  if(texel<.28){
    let grasses=soilScan(p*.37,vec2f(0.),lod-1.434);
    let stones=soilScan(p*.24,vec2f(.5,0.),lod-2.059);
    let crags=soilScan(p*.081,vec2f(0.,.5),lod-3.626);
    let dunes=soilScan(p*.059,vec2f(.5),lod-4.083);
    let arH=mix(mix(mix(grasses,dunes,sand),crags,rock),stones,packed);
    let near=1.-smoothstep(.09,.28,texel);
    ao=mix(1.,.52+.48*arH.r,near);
    rough=mix(.9,clamp(arH.g-wet*.39,.18,1.),near);
    albedo*=1.+near*(.33*clamp(arH.b-.44,-.25,.4)-.18*packed*(1.-arH.r));
  }
  if(close>0.){
    let twist=mat2x2f(.8,.6,-.6,.8);
    let local=twist*p*1.43;
    let grit=colourScan(2,local,lod+.516);
    let litter=colourScan(0,local*.69,lod-.019);
    let gritN=normalScan(2,local,lod+.516);
    let blades=normalScan(0,local*.69,lod-.019);
    let ds=transpose(twist)*(mix(blades*.36,(gritN+vec2f(.028,.014))*.51,grassyCrown)*vec2f(1.,-1.));
    var micro=vec3f(ds.x,0.,ds.y);
    var reliefTint=mix(litter.g-.51,grit.g-.415,bare);
    if(rock>.001){
      micro=mix(micro,stoneNormal(1,pos*.83,weight,lod-.269)*1.13,rock);
      reliefTint=mix(reliefTint,rockScan(1,pos*.83,weight,lod-.269).g-.255,rock);
    }
    albedo*=clamp(1.+close*.67*reliefTint,.73,1.35);
    detail+=micro*close;
  }
  let t=earthTangent(n);
  let dent=vec2f(dot(detail,t),dot(detail,cross(t,n)));
  return Soil(vec4f(albedo,rough),vec4f(dent+.5,ao*clamp(cv.r,.16,1.),wet));
}
`;

// Virtual tiles have a 4-texel apron on all sides, baked in world space.
// A 2D atlas keeps the largest budget within WebGPU's default array limit.
export const bakeWGSL=`
@group(2) @binding(0) var<storage,read> jobs:array<vec4u>;
@group(2) @binding(1) var pageColour:texture_storage_2d<rgba8unorm,write>;
@group(2) @binding(2) var pageDetail:texture_storage_2d<rgba8unorm,write>;
@compute @workgroup_size(8,8)
fn bakeLand(@builtin(global_invocation_id) id:vec3u){
  let job=jobs[id.z];
  let size=.15625*f32(1u<<job.z);
  let p=vec2f(job.xy)*size-1280.+(vec2f(id.xy)-3.5)*(size/120.);
  let coord=vec2u(job.w%16u,job.w/16u)*128u+id.xy;
  let soil=materialAt(p,size/120.);
  textureStore(pageColour,coord,soil.pigment);
  textureStore(pageDetail,coord,soil.detail);
}
`;
export const lightingWGSL=`
@group(2) @binding(1) var<storage,read> table:array<u32>;
@group(2) @binding(2) var leaseColour:texture_2d<f32>;
@group(2) @binding(3) var leaseDetail:texture_2d<f32>;
fn atlasUV(xz:vec2f,level:u32)->vec2f{
  let v=(xz+1280.)/(.15625*f32(1u<<level));
  let cell=vec2u(v);
  let key=level*1024u+(cell.y&31u)*32u+(cell.x&31u);
  let record=table[key];
  let tag=((cell.x>>5u)<<21u)|((cell.y>>5u)<<12u);
  if(record==0u||(record&0xfffff000u)!=tag){return vec2f(-1.);}
  let slot=(record&4095u)-1u;
  let origin=vec2f(vec2u(slot%16u,slot/16u)*128u+4u);
  return (origin+fract(v)*120.)/vec2f(textureDimensions(leaseColour));
}
// The upper quadrants hold occlusion, roughness and height for grass and
// gravel. Carry unwrapped derivatives across repeat seams. Keep the filter
// footprint inside its quadrant even when the view is nearly horizontal.
fn groundScan(q:vec2f,offset:vec2f,du:vec2f,dv:vec2f)->vec3f{
  let pad=clamp(abs(du)+abs(dv),vec2f(.0005),vec2f(.06));
  let st=offset+.5*clamp(fract(q),pad,1.-pad);
  return textureSampleGrad(strata,clamped,st,.5*du,.5*dv).rgb;
}
fn groundPair(q:vec2f,path:f32,dx:vec2f,dy:vec2f)->vec3f{
  var grass=vec3f(0.);var stone=vec3f(0.);
  if(path<1.){grass=groundScan(q*.37,vec2f(0.),dx*.37,dy*.37);}
  if(path>0.){stone=groundScan(q*.24,vec2f(.5,0.),dx*.24,dy*.24);}
  return mix(grass,stone,path);
}
// Intersect the eye ray with the scanned surface. The cached colour and
// directly sampled normals use the same hit, including on the road verge.
fn groundHit(xz:vec2f,ray:vec2f,path:f32,dx:vec2f,dy:vec2f)->vec2f{
  let mid=mix(.370,.357,path);
  let step=1./9.;
  var last=0.;
  for(var i=0;i<=9;i++){
    let t=f32(i)*step;
    let h=groundPair(xz+ray*(.5-t),path,dx,dy).b;
    let gap=clamp(.5-1.85*(h-mid),0.,1.)-t;
    if(gap<=0.){
      let hit=t-step*clamp(-gap/max(.0001,last-gap),0.,1.);
      return xz+ray*(.5-max(0.,hit));
    }
    last=gap;
  }
  return xz;
}
fn sampleSlope(p:vec2f,layer:i32,gx:vec2f,gy:vec2f)->vec2f{
  return earthSlope(textureSampleGrad(grain,repeating,p,layer,gx,gy).rgb,layer);
}
fn readPage(uv:vec2f)->Soil{
  return Soil(textureSampleLevel(leaseColour,clamped,uv,0.),textureSampleLevel(leaseDetail,clamped,uv,0.));
}
fn virtualGround(xz:vec2f,d:f32)->Soil{
  // The same mip is requested by CPU and shader. A ramp between adjacent
  // levels keeps a walking camera from crossing a hard resolution boundary.
  let lod=clamp(log2(max(.001,d)/(.15625*earth.focus.w)),0.,10.999);
  let a=atlasUV(xz,u32(lod));
  let b=atlasUV(xz,u32(lod)+1u);
  if(a.x<0.&&b.x<0.){return materialAt(xz,.15625*exp2(lod)/120.);}
  if(a.x<0.){return readPage(b);}
  let first=readPage(a);
  if(b.x<0.){return first;}
  let second=readPage(b);
  let blend=smoothstep(.08,.92,fract(lod));
  return Soil(mix(first.pigment,second.pigment,blend),mix(first.detail,second.detail,blend));
}
struct SoilOutput {
  @location(0) radiance:vec4f,
  @location(1) motion:vec2f
}
@fragment fn groundFS(surface:GroundVertex)->SoilOutput{
  let p=surface.position;
  // Physical page resolution depends on distance and budget. Recover
  // sub-page detail from the compressed scans with the actual screen
  // footprint, using the same projections as the cached colour layers.
  var xz=p.xz;
  let gx=dpdx(xz);let gy=dpdy(xz);
  let uv=earthUV(xz);
  let masks=textureSampleLevel(biome,clamped,uv,0.);
  let track=1.-smoothstep(.017,.072,abs(masks.a-.786));
  let det=gx.x*gy.y-gy.x*gx.y;
  let rutGradient=dpdx(track)*vec2f(gy.y,-gy.x)+dpdy(track)*vec2f(-gx.y,gx.x);
  let rutSlope=rutGradient*(.037*sign(det)/max(1.e-11,abs(det)));
  if(p.y<=0.||(g.size.z<0.&&p.y<g.moon.w-.012)){discard;}
  let d=length(g.eye.xyz-p);
  let baseN=normalize(surface.face);
  let tangent=earthTangent(baseN);
  let V=normalize(g.eye.xyz-p);
  let footprint=max(length(gx),length(gy));
  let near=(1.-smoothstep(16.,72.,d))*smoothstep(.39,.81,baseN.y);
  let fine=(1.-smoothstep(5.,36.,d))*(1.-smoothstep(.009,.046,footprint));
  let cliffMask=textureSampleLevel(gradient,clamped,uv,0.).a;
  let exposed=near*smoothstep(.9,2.7,p.y);
  let ndv=dot(V,baseN);
  let trace=exposed*(1.-smoothstep(4.,14.,d))*(1.-smoothstep(.006,.018,footprint))*
            (1.-smoothstep(.18,.68,cliffMask))*smoothstep(.12,.4,ndv);
  if(trace>.001){
    let path=max(smoothstep(.07,.85,masks.b),smoothstep(.29,.53,masks.a));
    let ray=(V.xz-baseN.xz*ndv)*(mix(.042,.052,path)*trace/max(.32,ndv));
    xz=groundHit(xz,ray,path,gx,gy);
  }
  let material=virtualGround(xz,d);
  var grainSlope=material.detail.xy-.5;
  let wet=material.detail.a;
  var modulation=1.;
  var moisture=g.ground.w;
  var cavity=1.;
  var microRough=0.;
  if(near>.001){
    let broadUV=xz*.062+sin(xz.yx*.11)*.038;
    let roughGrass=textureSampleGrad(pigments,repeating,broadUV,3,gx*.062,gy*.062).g;
    let grass=textureSampleGrad(pigments,repeating,xz*.37,0,gx*.37,gy*.37).g;
    let contrast=(roughGrass-.38)*.35+(grass-.51)*.43;
    let road=smoothstep(.29,.53,masks.a+contrast*.36);
    let path=max(smoothstep(.07,.85,masks.b+contrast*.84),road);
    let cliff=smoothstep(.05,.94,cliffMask+contrast*1.24);
    let crown=smoothstep(.865,.98,masks.a)*smoothstep(.41,.64,roughGrass);
    let shoulder=max(path*(1.-.45*crown*road),wet);
    let ground=exposed*(1.-cliff*(1.-path));
    let turf=sampleSlope(xz*.37,0,gx*.37,gy*.37)*2.42+
             sampleSlope(broadUV,3,gx*.062,gy*.062)*.56;
    let gravel=sampleSlope(xz*.24,2,gx*.24,gy*.24)*1.93*(1.-.22*track*road);
    var tilt=mix(turf,gravel,shoulder)+rutSlope*road;
    if(fine>.001){
      let turn=mat2x2f(.8,.6,-.6,.8);
      let local=turn*xz*1.43;
      let du=turn*gx*1.43;let dv=turn*gy*1.43;
      let grit=sampleSlope(local,2,du,dv);
      let blades=sampleSlope(local*.69,0,du*.69,dv*.69);
      tilt+=transpose(turn)*mix(blades*.94,grit*.66,shoulder)*fine;
      // Recover individual blades and stones from the same texels as
      // their normals. Avoid a hard dirt/grass switch at the road verge.
      let pebbles=textureSampleGrad(pigments,repeating,xz*.24,2,gx*.24,gy*.24).g;
      let primary=mix(grass-.515,pebbles-.414,shoulder);
      let microGrass=textureSampleGrad(pigments,repeating,local*.69,0,du*.69,dv*.69).g;
      let microRock=textureSampleGrad(pigments,repeating,local,2,du,dv).g;
      let veins=mix(microGrass-.515,microRock-.414,shoulder);
      // Centre the independent scans so the gravel keeps its original
      // colour. Humps catch light even when the whole road is shaded.
      // Catch the broader contours of individual stones and turf clumps.
      // The derivatives span 16 mm. The original high-frequency normals
      // still supply the fine grain on top.
      let k=vec2f(.008,0.);
      let ridgeSlope=vec2f(
        groundPair(xz-k.xy,shoulder,gx,gy).b-groundPair(xz+k.xy,shoulder,gx,gy).b,
        groundPair(xz-k.yx,shoulder,gx,gy).b-groundPair(xz+k.yx,shoulder,gx,gy).b);
      tilt+=ridgeSlope*mix(2.60,2.05,shoulder)*fine;
      let relief=groundPair(xz,shoulder,gx,gy);
      let occlusion=relief.r-mix(.740,.412,shoulder);
      let ridge=relief.b-mix(.370,.357,shoulder);
      let depth=clamp((.97-.20*shoulder)*occlusion+1.32*ridge,-.51,.37);
      modulation+=ground*fine*clamp(.83*veins+.36*primary+.55*depth,-.38,.41);
      cavity+=ground*fine*clamp(.56*depth+.24*primary,-.39,.24);
      microRough=ground*fine*clamp(-.12-.38*ridge-.17*veins,-.22,.08);
      moisture*=1.+ground*fine*(smoothstep(.04,.24,veins)-.35);
    }
    tilt*=inverseSqrt(1.+.29*dot(tilt,tilt));
    grainSlope=mix(grainSlope,tilt,ground);
  }
  let n=normalize(baseN+grainSlope.x*tangent+grainSlope.y*cross(tangent,baseN));
  let roughness=clamp(material.pigment.a+microRough-.11*moisture,.2,.99);
  let ao=material.detail.b*surface.cavity*cavity;
  let albedo=modulation*pow(max(vec3f(.001),material.pigment.rgb),vec3f(2.17));
  let lit=shadeAt(p+baseN*.026);
  // A horizontal surface sees almost constant hemispherical light.
  // Use a broad patch of open sky to reveal subtle slopes under cover.
  let skyTilt=clamp(1.+.56*exposed*dot(n-baseN,vec3f(.66,.55,-.51)),.59,1.34);
  let sky=mix(g.ground.rgb,g.sky.rgb,.5+.5*n.y)*skyTilt;
  let sun=g.key.rgb*max(.0,dot(n,g.sun.xyz))*lit;
  let diffuse=albedo*(sky*ao+sun*sqrt(ao))*.31830989;
  let H=normalize(g.sun.xyz+V);
  let nv=max(.02,dot(n,V));
  let nh=max(0.,dot(n,H));
  let vh=max(0.,dot(V,H));
  let a2=pow(roughness,4.);
  let f0=mix(.025,.043,wet);
  let fresnel=f0+(1.-f0)*pow(1.-vh,5.);
  let distribution=a2/(3.14159*pow(max(.002,1.+(a2-1.)*nh*nh),2.));
  let k=.125*pow(roughness+1.,2.);
  let gv=mix(nv,1.,k);
  let gl=mix(max(.0,dot(n,g.sun.xyz)),1.,k);
  let spec=min(.9,.25*distribution*fresnel/(gv*gl));
  let result=diffuse+spec*sun*ao+lamplight(p,n,albedo,roughness)*ao;
  return SoilOutput(vec4f(haze(result,p),1.),velocity(surface.current,surface.previous));
}
`;
