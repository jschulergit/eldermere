// Indexed blade meshes are shared with the WebGL path. Motion is the
// projected displacement of each deformed vertex, not of the grass root.
export const meadowRaster=`
struct BladePoint {
  @location(0) p:vec3f,
  @location(1) n:vec3f,
  @location(2) c:vec3f,
  @location(3) flex:vec4f,
  @location(4) root:vec4f,
  @location(5) phenotype:vec4f,
  @location(6) shape:vec4f,
  @location(7) wind:vec4f,
  @location(8) pressure:vec4f,
  @location(9) former:vec4f
}
struct PastureVertex {
  @builtin(position) clip:vec4f,
  @location(0) now:vec4f,
  @location(1) prior:vec4f,
  @location(2) world:vec3f,
  @location(3) n:vec3f,
  @location(4) albedo:vec3f,
  @location(5) masks:vec4f,
  @location(6) rest:vec3f
}
struct PastureOutput {
  @location(0) light:vec4f,
  @location(1) velocity:vec2f
}
fn bladeTurn(v:vec2f,a:vec2f)->vec2f{
  return vec2f(a.x*v.x-a.y*v.y,a.y*v.x+a.x*v.y);
}
fn bladeRest(i:BladePoint)->vec3f{
  let r=bladeTurn(i.p.xz*i.shape.x+i.flex.zw*i.shape.y,i.phenotype.xy);
  return vec3f(r.x,i.p.y,r.y);
}
fn bentBlade(i:BladePoint,leaf:vec3f,breeze:vec2f,hit:vec4f,fade:f32)->vec3f{
  let weight=i.flex.y*i.root.w;
  let push=(hit.xy*2.-1.)*i.flex.x;
  let xz=leaf.xz+breeze*weight+push;
  let crop=hit.z*clamp(i.flex.x*1.6,0.,1.);
  let y=(leaf.y-.56*dot(breeze,breeze)*weight)*(1.-crop);
  return i.root.xyz+vec3f(xz.x,y,xz.y)*(i.root.w*fade);
}
@vertex fn bladeShadow(i:BladePoint)->@builtin(position) vec4f{
  let p=bentBlade(i,bladeRest(i),i.wind.xy,i.pressure,i.shape.z);
  return g.shadowVP*vec4f(p,1.);
}
@vertex fn bladeVertex(i:BladePoint)->PastureVertex{
  let leaf=bladeRest(i);
  let p=bentBlade(i,leaf,i.wind.xy,i.pressure,i.shape.z);
  let old=bentBlade(i,leaf,i.wind.zw,i.former,i.shape.w);
  let tip=i.flex.x;
  let f=bladeTurn(i.n.xz,i.phenotype.xy)-i.wind.xy*(.4+.6*tip)-(i.pressure.xy*2.-1.)*.83*tip;
  let n=normalize(vec3f(f.x,i.n.y,f.y));
  let dry=i.phenotype.z;
  let kind=i.pressure.w;
  var c=i.c;
  if(kind<.25){
    let green=vec3f(.052,.146,.019);
    let chartreuse=vec3f(.195,.241,.042);
    let hay=mix(vec3f(.421,.288,.059),vec3f(.283,.107,.027),smoothstep(.79,1.,dry));
    let hue=mix(mix(green,chartreuse,smoothstep(.03,.61,dry)),hay,smoothstep(.39,1.,dry));
    let fleck=.075*sin(i.p.x*53.+i.p.z*35.)+.19*i.wind.x;
    let occlusion=mix(vec3f(.19,.196,.13),vec3f(1.32,1.29,1.27)+fleck,pow(tip,1.37));
    c*=hue*occlusion;
  }else if(kind<.75){
    c*=mix(vec3f(.46,.68,.26),vec3f(.86,.72,.47),min(1.,dry));
    if(dry>1.05){c*=vec3f(1.23,.73,.58);}
  }
  let brightness=i.phenotype.w*(1.-.37*i.pressure.z);
  let clip=g.vp*vec4f(p,1.);
  let mask=vec4f(tip,kind,i.former.w*tip*i.shape.z,max(0.,dot(n,vec3f(-.26,.78,.58))));
  return PastureVertex(clip,clip,g.prevVP*vec4f(old,1.),p,n,c*brightness,mask,i.root.xyz+leaf*i.root.w);
}
fn meadowDew(q:vec3f,weight:f32,spec:f32)->f32{
  let cell=vec2f(q.x+.531*q.z,q.y-.726*q.z+.145*q.x)*22.;
  let aa=clamp(length(fwidth(cell))*.36,.016,.39);
  if(g.ground.w*weight<=0.){return 0.;}
  var h=fract(floor(cell.xyx)*vec3f(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  h=fract((h.xxy+h.yzz)*h.zyx);
  let v=fract(cell)-.18-.64*h.xy;
  let r=.058+.065*h.y;
  let bead=1.-smoothstep(max(0.,r-aa),r+aa,length(v));
  let core=v+r*vec2f(.28,-.33);
  let lens=.16+.84*exp(-4.7*dot(core,core)/(r*r+aa*aa));
  let energy=bead*mix(lens,1.,smoothstep(.025,.11,aa))*min(1.,r*r/(aa*aa))*smoothstep(.68,.97,h.z);
  return g.ground.w*weight*(energy*(.42+1.3*spec)+.026*spec*spec);
}
@fragment fn bladeFragment(i:PastureVertex)->PastureOutput{
  let p=i.world;
  let n=normalize(i.n);
  let tip=i.masks.x;
  let ear=1.-smoothstep(.05,.2,abs(i.masks.y-.5));
  let blade=1.-step(.75,i.masks.y);
  let d=distance(g.eye.xyz,p);
  let view=(g.eye.xyz-p)/max(d,.0001);
  let incidence=dot(n,g.sun.xyz);
  let facing=max(0.,incidence);
  let toward=max(0.,-dot(view,g.sun.xyz));
  let lobe=toward*toward*toward*toward;
  let direct=g.key.rgb*shadeAt(p);
  let ambient=mix(g.ground.rgb,g.sky.rgb,n.y*.5+.5);
  let pigment=i.albedo;
  var col=pigment*(ambient+direct*facing)*.31830989;
  let sun=direct*(1.-g.sun.w);
  let through=clamp(-incidence*sign(dot(n,view)),0.,1.);
  let leafMask=.46+.55*tip+.21*ear;
  let scatter=.101*through+(.082+.171*toward)*lobe;
  let green=smoothstep(-.04,.14,pigment.g-pigment.r);
  let filterTint=mix(vec3f(1.03,.96,.82),vec3f(1.08,1.24,.55),green);
  col+=sun*filterTint*pigment*(leafMask*scatter);
  let spec=max(0.,dot(n,normalize(g.sun.xyz+view+vec3f(0.,.008,0.))));
  let sheen=pow(spec,15.);
  let rim=pow(toward,3.)*.19;
  let gold=mix(vec3f(.81,1.08,.37),vec3f(1.,.79,.34),smoothstep(.0,.25,pigment.r-pigment.g));
  col+=sun*blade*tip*tip*gold*((.013+.029*ear)*sheen+rim*(.15+.22*ear)*i.masks.w);
  let peak=max(col.r,max(col.g,col.b));
  col/=1.+blade*smoothstep(1.3,7.,d)*(.14+.29*ear)*max(peak-.58,0.);
  let dew=meadowDew(i.rest,i.masks.z*(1.-smoothstep(10.,24.,d)),pow(spec,4.));
  col+=mix(sun,vec3f(sun.x),.58)*dew+lamplight(p,n,pigment,1.);
  return PastureOutput(vec4f(haze(col,p),1.),velocity(i.now,i.prior));
}

struct VisitorPoint {
  @location(0) p:vec3f,
  @location(1) normal:vec3f,
  @location(2) color:vec3f,
  @location(3) wing:f32,
  @location(4) a:vec4f,
  @location(5) b:vec4f,
  @location(6) oldA:vec4f,
  @location(7) oldB:vec4f,
  @location(8) rootA:vec4f,
  @location(9) rootB:vec4f,
  @location(10) phase:vec4f
}
struct FlightPose {
  world:vec3f,
  normal:vec3f
}
fn flap(x:vec3f,f:vec2f,b:vec2f)->vec3f{
  let local=bladeTurn(x.xy,f);
  let v=bladeTurn(vec2f(local.x,x.z),b);
  return vec3f(v.x,local.y,v.y);
}
fn meadowInsect(i:VisitorPoint,a:vec3f,b:vec3f,eye:vec4f)->FlightPose{
  let t=fract(eye.w*i.phase.x+i.phase.y);
  let u=select(1.-smoothstep(.65,1.,t),smoothstep(.15,.5,t),t<.5);
  let fly=sin(u*3.14159265);
  let ax=eye.w+i.phase.y*16.;
  let sway=vec3f(.19*cos(3.4*ax),.39+.135*sin(5.*ax),.27*sin(3.*ax));
  let center=mix(a,b,u)+sway*fly;
  let theta=atan2(b.x-a.x,b.z-a.z)+3.14159265*step(.5,t)+.66*sin(ax*4.)*fly;
  let yaw=vec2f(cos(theta),-sin(theta));
  let angle=i.wing*select(1.18+.21*sin(6.*ax)+fly*(-.68+sin(49.*ax)*.99),sin(194.*ax)*.69,i.phase.z>.5);
  let swing=vec2f(cos(angle),sin(angle));
  let d=distance(center,eye.xyz);
  let summer=smoothstep(6.1,7.3,g.key.w)*(1.-smoothstep(16.8,17.95,g.key.w));
  let scale=summer*(1.-smoothstep(8.,14.,d))*smoothstep(.19,.47,d);
  return FlightPose(center+flap(i.p,swing,yaw)*scale,flap(i.normal,swing,yaw));
}
@vertex fn visitorVertex(i:VisitorPoint)->PastureVertex{
  let pose=meadowInsect(i,i.a.xyz,i.b.xyz,g.eye);
  let old=meadowInsect(i,i.oldA.xyz,i.oldB.xyz,g.lastEye);
  let clip=g.vp*vec4f(pose.world,1.);
  return PastureVertex(clip,clip,g.prevVP*vec4f(old.world,1.),pose.world,pose.normal,i.color,vec4f(0.),pose.world);
}
@fragment fn visitorFragment(i:PastureVertex,@builtin(front_facing) front:bool)->PastureOutput{
  let n=normalize(i.n)*select(-1.,1.,front);
  let d=g.key.rgb*shadeAt(i.world)*max(0.,dot(g.sun.xyz,n));
  let lit=i.albedo*(mix(g.ground.rgb,g.sky.rgb,n.y*.5+.5)+d)*.31830989;
  return PastureOutput(vec4f(haze(lit,i.world),1.),velocity(i.now,i.prior));
}
@vertex fn silkVertex(i:VisitorPoint)->PastureVertex{
  let base=mix(i.rootA.xyz,i.rootB.xyz,i.p.x);
  let p=mix(base,mix(i.a.xyz,i.b.xyz,i.p.x),i.p.y);
  let old=mix(base,mix(i.oldA.xyz,i.oldB.xyz,i.p.x),i.p.y);
  let clip=g.vp*vec4f(p,1.);
  let view=g.eye.xyz-p;
  let glint=pow(max(0.,dot(normalize(view),-g.sun.xyz)),3.);
  let dew=smoothstep(.72,.95,i.wing)*g.ground.w;
  let opacity=(.037+.105*glint+.55*dew)*i.wing*i.phase.w*(1.-smoothstep(1.8,6.,length(view)));
  return PastureVertex(clip,clip,g.prevVP*vec4f(old,1.),p,i.normal,i.color,vec4f(opacity),p);
}
@fragment fn silkFragment(i:PastureVertex)->PastureOutput{
  return PastureOutput(vec4f(vec3f(.87,.95,1.)*i.masks.x,0.),velocity(i.now,i.prior));
}
`;
