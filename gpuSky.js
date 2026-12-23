// Use the same noise seed, star coordinates and lunar atlas as night.js.
// The sky also shades reflected rays, so estimate angular pixel size without
// screen derivatives across the waterline.
export const eveningWGSL=`
@group(1) @binding(10) var nightNoise:texture_2d<f32>;
fn veil(p:vec2f)->f32{
  let f=fract(p);
  return textureSampleLevel(nightNoise,repeatS,(floor(p)+f*f*(3.-2.*f)+.5)/256.,0.).r;
}
fn wisps(p:vec2f)->f32{
  let r=mat2x2f(1.69,1.18,-1.18,1.69);
  let a=r*p;let b=r*a;let c=r*b;
  return .515*veil(p)+.254*veil(a)+.132*veil(b)+.066*veil(c)+.033*veil(r*c);
}
fn pinpoints(p:vec2f,level:f32,strength:f32,px:f32)->vec3f{
  let cell=floor(p);
  var h=fract(cell.xyx*vec3f(.1031,.103,.0973));
  h+=vec3f(dot(h,h.yxz+33.33));
  h=fract((h.xxy+h.yzz)*h.zyx);
  let delta=fract(p)-mix(vec2f(.18),vec2f(.82),h.xy);
  let f=pow(saturate((h.z-1.+level)/level),4.)*strength;
  let width=.019+.018*f;
  let variance=width*width+.34*px*px;
  let energy=exp(-dot(delta,delta)/variance)*width*width/variance;
  let blink=.91+.09*sin(1.9*g.eye.w+cell.y*1.2+cell.x*4.);
  return mix(vec3f(.61,.78,1.),vec3f(1.,.855,.68),h.x*h.x)*energy*f*blink;
}
fn starlight(d:vec3f)->vec3f{
  let moon=g.moon.xyz;
  let alt=max(0.,d.y);
  let horizon=exp(-alt*5.7);
  let theta=length(d-moon);
  let glow=exp(-theta*4.1);
  let dome=d.xz/(1.+alt);
  let pixel=2./(g.size.y*g.clip.z*(1.+alt));
  let cell=dome*7.6;
  let grains=wisps(cell*4.2);
  let lane=dot(d,normalize(vec3f(.56,-.74,-.36)))+.113*(grains-.5);
  let dust=exp(-21.*lane*lane)*(.27+.73*grains);
  let split=1.-.65*exp(-370.*lane*lane);
  let stars=pinpoints(dome*53.,.34,1.36,pixel*53.)+pinpoints(dome*129.+.33,.33,.51,pixel*129.)
           +pinpoints(dome*233.,.42,.41,pixel*233.)*dust;
  var space=mix(vec3f(.002,.004,.017),vec3f(.039,.074,.15),horizon);
  space+=vec3f(.041,.049,.093)*dust*split*(.21+.79*wisps(cell))*(1.-horizon);
  space+=vec3f(.041,.073,.115)*glow;
  space+=stars*smoothstep(.014,.28,alt)*(1.-.81*glow);
  let bank=d.xz/(.16+alt)*vec2f(.94,1.55)-g.eye.w*vec2f(.008,.0024);
  let cloud=wisps(bank);
  let cover=smoothstep(.48,.73,cloud)*smoothstep(.01,.18,alt)*(.96-.76*exp(-theta*theta*28.));
  let edge=1.-smoothstep(.59,.77,cloud);
  let mist=mix(vec3f(.011,.021,.05),vec3f(.036,.064,.116),edge)+vec3f(.205,.31,.47)*glow*(.19+.81*edge);
  space=mix(space,mist,cover);
  space+=vec3f(.25,.39,.64)*exp(-theta*18.)+vec3f(.39,.54,.74)*exp(-theta*46.);
  let disc=.034;
  let soft=max(.00018,pixel*.84);
  if(theta<disc+soft){
    let right=normalize(vec3f(-moon.z,0.,moon.x));
    let up=cross(right,moon);
    let xy=vec2f(dot(d,right),dot(d,up))/disc;
    let z=sqrt(max(0.,1.-dot(xy,xy)));
    let atlas=vec2f(.5+atan2(xy.x,max(.001,z))*.15915494,.5-asin(clamp(xy.y,-1.,1.))*.3183099);
    let sample=textureSampleLevel(lunar,repeatS,atlas,1.45).g;
    let mineral=vec3f(1.,.946,.827)*(.15+3.45*pow(sample,4.05))*(.58+.52*z+.135*xy.x);
    space=mix(space,mineral*(1.-.32*cover),1.-smoothstep(disc-soft,disc+soft,theta));
  }
  return space;
}
`;
