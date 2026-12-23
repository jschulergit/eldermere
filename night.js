import * as T from 'three';

// Periodic noise for high cirrus and the dust lanes between the stars.
export function dustTexture(){
  let seed=348127;
  const bytes=Uint8Array.from({length:256*256},()=>{
    seed=Math.imul(seed,1664525)+1013904223|0;
    return seed>>>24;
  });
  const tex=new T.DataTexture(bytes,256,256,T.RedFormat);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.generateMipmaps=true;tex.minFilter=T.LinearMipMapLinearFilter;
  tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  return tex;
}

export const nightSky=`
uniform sampler2D moonMap,skyNoise;
uniform vec3 moon;
uniform float night;
float veilNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  return texture2D(skyNoise,(i+f*f*(3.-2.*f)+.5)/256.).r;
}
float wisps(vec2 p){
  mat2 R=mat2(1.69,1.18,-1.18,1.69);
  float n=.515*veilNoise(p);p=R*p;
  n+=.254*veilNoise(p);p=R*p;
  n+=.132*veilNoise(p);p=R*p;
  n+=.066*veilNoise(p);p=R*p;
  return n+.033*veilNoise(p);
}
vec3 pinpoints(vec2 p,float level,float strength){
  // The same world-anchored field is used by the main and mirror cameras.
  vec2 cell=floor(p);
  vec3 h=fract(cell.xyx*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yxz+33.33);
  h=fract((h.xxy+h.yzz)*h.zyx);
  float pixel=max(.00001,length(dFdx(p))+length(dFdy(p)))*.5;
  vec2 delta=fract(p)-mix(vec2(.18),vec2(.82),h.xy);
  float m=clamp((h.z-1.+level)/level,0.,1.);
  float flux=pow(m,4.)*strength;
  float w=.019+.018*flux;
  float variance=w*w+.34*pixel*pixel;
  float energy=exp(-dot(delta,delta)/variance)*(w*w/variance);
  float twinkle=.91+.09*sin(1.9*clock+cell.y*1.2+cell.x*4.);
  vec3 tone=mix(vec3(.61,.78,1.),vec3(1.,.855,.68),h.x*h.x);
  return tone*energy*flux*twinkle;
}
vec3 starlight(vec3 d){
  vec3 rightAxis=normalize(vec3(-moon.z,0.,moon.x));
  float alt=max(0.,d.y);
  float horizon=exp(-alt*5.7);
  float theta=length(d-moon);
  float glow=exp(-theta*4.1);
  vec2 dome=d.xz/(1.+alt);
  float latitude=dot(d,normalize(vec3(.56,-.74,-.36)));
  vec2 skyCell=dome*7.6;
  float grains=wisps(skyCell*4.2);
  float lane=latitude+.113*(grains-.5);
  float dust=exp(-21.*lane*lane)*(.27+.73*grains);
  float split=1.-.65*exp(-370.*lane*lane);
  vec3 stars=pinpoints(dome*53.,.34,1.36)+pinpoints(dome*129.+.33,.33,.51);
  stars+=pinpoints(dome*233.,.42,.41)*dust;
  vec3 space=mix(vec3(.002,.004,.017),vec3(.039,.074,.15),horizon);
  space+=vec3(.041,.049,.093)*dust*split*(.21+.79*wisps(skyCell))*(1.-horizon);
  space+=vec3(.041,.073,.115)*glow;
  space+=stars*smoothstep(.014,.28,alt)*(1.-.81*glow);
  // Slower movement of high, broken banks above the ridge line.
  vec2 skyXY=d.xz/(.16+alt);
  vec2 p=skyXY*vec2(.94,1.55)-clock*vec2(.008,.0024);
  float cloud=wisps(p);
  float cover=smoothstep(.48,.73,cloud)*smoothstep(.01,.18,alt);
  cover*=.96-.76*exp(-theta*theta*28.);
  float edge=1.-smoothstep(.59,.77,cloud);
  vec3 mist=mix(vec3(.011,.021,.05),vec3(.036,.064,.116),edge);
  mist+=vec3(.205,.31,.47)*glow*(.19+.81*edge);
  space=mix(space,mist,cover);
  space+=vec3(.25,.39,.64)*exp(-theta*18.)+vec3(.39,.54,.74)*exp(-theta*46.);
  float disc=.034;
  float soft=max(.00018,fwidth(theta)*.64);
  if(theta<disc+soft){
    vec3 up=cross(rightAxis,moon);
    vec2 xy=vec2(dot(d,rightAxis),dot(d,up))/disc;
    float z=sqrt(max(0.,1.-dot(xy,xy)));
    vec2 atlas=vec2(.5+atan(xy.x,max(.001,z))*.15915494,.5-asin(clamp(xy.y,-1.,1.))*.3183099);
    float surface=textureLod(moonMap,atlas,1.45).g;
    vec3 lunar=vec3(1.,.946,.827)*(.15+3.45*pow(surface,4.05))*(.58+.52*z+.135*xy.x);
    space=mix(space,lunar*(1.-.32*cover),1.-smoothstep(disc-soft,disc+soft,theta));
  }
  return space;
}
`;
