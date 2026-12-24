import * as T from 'three';
import {makeResolve} from './resolve.js';

// Keep the view in linear HDR until the last full-screen pass. Reconstruct the
// camera ray from the depth buffer, so sky and foreground are treated separately.
export function optics(renderer,camera,scene,light,buffers,sun,close,land){
  const depth=new T.DepthTexture(2,2,buffers.depth);
  const target=new T.WebGLRenderTarget(2,2,{type:buffers.color,samples:buffers.msaa,depthTexture:depth});
  const glare=new T.WebGLRenderTarget(1,1,{type:buffers.color,depthBuffer:false});
  const buffer=glare.clone();
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const u={frame:{value:target.texture},zBuf:{value:depth},glare:{value:glare.texture},source:{value:target.texture},
    direction:{value:new T.Vector2()},pixel:{value:new T.Vector2()},light:{value:light.solar},moon:{value:light.moon},
    sunScreen:{value:new T.Vector3()},nearZ:{value:.4},farZ:{value:3900},density:{value:0},
    eye:{value:camera.position},invProj:{value:camera.projectionMatrixInverse},camWorld:{value:camera.matrixWorld},
    focusPlane:{value:0},cinema:{value:0},time:{value:0},dusk:{value:0},night:{value:0},threshold:{value:0}};
  const resolve=makeResolve(renderer,camera,buffers,u,sun,close,land);
  const shader=fragmentShader=>new T.ShaderMaterial({uniforms:u,depthWrite:false,depthTest:false,
    vertexShader:'varying vec2 tc;void main(){tc=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader});
  const spread=shader(`
    uniform vec2 direction;uniform sampler2D source;uniform float threshold;varying vec2 tc;
    vec3 sampleAt(vec2 xy){
      vec3 col=texture2D(source,xy).rgb;
      float y=dot(col,vec3(.2126,.7152,.0722));
      return min(vec3(4.),col)*mix(1.,smoothstep(.38,1.8,y),threshold);
    }
    void main(){
      vec3 col=sampleAt(tc)*.227027;
      for(int i=1;i<=4;i++){
        vec2 d=float(i)*direction;
        col+=(sampleAt(tc+d)+sampleAt(tc-d))*(i==1?.1945946:i==2?.1216216:i==3?.054054:.016216);
      }
      gl_FragColor=vec4(col,1.);
    }`);
  const finish=shader(processFrame);
  const lite=shader(`
    uniform sampler2D frame; varying vec2 tc;
    void main(){
      gl_FragColor=texture2D(frame,tc);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`);
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),finish);
  quad.frustumCulled=false;
  let width=0,height=0;
  const vec=new T.Vector2(),screen=new T.Vector3();
  return (t,gold,quality,night,meter)=>{
    const render=(name,output,object,eye)=>meter.run(name,()=>{
      renderer.setRenderTarget(output);renderer.render(object,eye);
    });
    u.night.value=night;
    renderer.getDrawingBufferSize(vec);
    const samples=quality&&quality<3?buffers.msaa:0;
    if(target.samples!==samples){
      target.dispose();target.samples=samples;
    }
    if(vec.x!==width||vec.y!==height){
      width=vec.x;height=vec.y;
      u.pixel.value.set(1/width,1/height);
      target.setSize(width,height);
      buffer.setSize(Math.ceil(width/5),Math.ceil(height/5));
      glare.setSize(buffer.width,buffer.height);
    }
    u.frame.value=target.texture;
    u.cinema.value=quality===3?1:0;
    u.focusPlane.value=quality===3&&camera.userData.meadowFocus?camera.userData.stagRange:0;
    resolve.begin(quality===3,width,height);
    if(!quality){
      render('World and shadows',target,scene,camera);
      quad.material=lite;render('Lens and tone curve',null,quad,ortho);return;
    }
    u.nearZ.value=camera.near;u.farZ.value=camera.far;u.density.value=scene.fog.density;u.time.value=t;u.dusk.value=gold;
    screen.copy(light.solar).transformDirection(camera.matrixWorldInverse);const front=screen.z<-.15;
    if(front)screen.applyMatrix4(camera.projectionMatrix);
    u.sunScreen.value.set(.5+.5*screen.x,.5+.5*screen.y,front?1:0);
    const haze=scene.fog.density;scene.fog.density=0;
    render('World and shadows',target,scene,camera);scene.fog.density=haze;
    if(quality===3)meter.run('Temporal resolve',()=>{u.frame.value=resolve.finish(target.texture,night);});
    quad.material=spread;
    u.direction.value.set(1/buffer.width,0);u.source.value=u.frame.value;u.threshold.value=1;
    render('Bloom horizontal',buffer,quad,ortho);
    u.direction.value.set(0,1/buffer.height);u.source.value=buffer.texture;u.threshold.value=0;
    render('Bloom vertical',glare,quad,ortho);
    quad.material=finish;
    render('Lens and tone curve',null,quad,ortho);
  };
}
const processFrame=`
varying vec2 tc;
uniform sampler2D frame,glare;
uniform highp sampler2D zBuf;
uniform mat4 invProj,camWorld;
uniform vec3 light,moon,eye,sunScreen;
uniform vec2 pixel;
uniform float nearZ,farZ,density,time,dusk,night,cinema,focusPlane;
float zAt(vec2 uv){
  float z=textureLod(zBuf,uv,0.).r;
  #ifdef USE_REVERSED_DEPTH_BUFFER
    return nearZ*farZ/(nearZ+(farZ-nearZ)*z);
  #else
    return nearZ*farZ/(nearZ+(farZ-nearZ)*(1.-z));
  #endif
}
vec3 viewAt(vec2 uv,float z){
  vec4 p=invProj*vec4(uv*2.-1.,1.,1.);
  return p.xyz*(z/-p.z);
}
float hash(vec2 p){
  vec3 p3=fract(p.xyx*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float valueNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
}
float ao(vec3 pos,float z){
  vec3 dx=dFdx(pos),dy=dFdy(pos);
  // Keep derivatives uniform across the quad. Beyond the contact fade or
  // on the sky, no depth samples from this term can affect the output.
  if(z>=690.||z>=farZ*.995)return 1.;
  if(cinema>.5&&z<27.){
    // Choose neighbours on the same surface when fine hairs break a
    // derivative quad, so a single strand cannot darken four skin pixels.
    vec2 u=vec2(pixel.x*2.,0.),v=vec2(0.,pixel.y*2.);
    vec3 a=viewAt(tc+u,zAt(tc+u))-pos,b=pos-viewAt(tc-u,zAt(tc-u));
    vec3 c=viewAt(tc+v,zAt(tc+v))-pos,d=pos-viewAt(tc-v,zAt(tc-v));
    dx=abs(a.z)<abs(b.z)?a:b;dy=abs(c.z)<abs(d.z)?c:d;
  }
  vec3 n=normalize(cross(dx,dy));
  if(dot(n,pos)>0.)n=-n;
  float span=clamp(1630./(z+18.),4.2,34.);
  float radius=clamp(z*.032+.48,.55,6.);
  float occ=0.;
  float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float a=seed*2.4;
  vec2 dir=vec2(cos(a),sin(a));
  for(int i=0;i<12;i++){
    dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    float f=(float(i)+.51)/12.;
    vec2 st=tc+dir*pixel*(1.3+span*f*f);
    vec3 dv=viewAt(st,zAt(st))-pos;
    float d=max(.001,length(dv));
    float crease=mix(1.,smoothstep(.009,.061,d),cinema);
    occ+=crease*max(0.,dot(n,dv)/d-.12)*(1.-smoothstep(.13*radius,radius,d));
  }
  return max(.54,1.-occ*.143);
}
// Focus on the stag's head and shoulders. A small aperture keeps the ridge
// readable. Disks nearer the lens spread further than distant trees.
vec3 lens(vec3 centre,float z){
  if(focusPlane==0.)return centre;
  float radius=min(3.85,abs(1./max(.12,z)-1./focusPlane)*5.9);
  float px=radius*clamp(.000926/pixel.y,.76,2.25);
  if(px<.19)return centre;
  vec2 axis=vec2(.86,.51);
  vec3 lightSum=centre*1.7;
  float total=1.7;
  for(int i=0;i<12;i++){
    vec2 uv=tc+pixel*axis*px*sqrt((float(i)+.5)/12.);
    float t=zAt(uv);
    float weight=1.-.89*smoothstep(.052,.27,abs(1./t-1./z));
    lightSum+=weight*textureLod(frame,uv,0.).rgb;
    total+=weight;
    axis=mat2(-.73737,.67549,-.67549,-.73737)*axis;
  }
  return mix(centre,lightSum/total,smoothstep(.19,.76,px));
}
void main(){
  float z=zAt(tc);
  vec3 pos=viewAt(tc,z);
  vec3 ray=mat3(camWorld)*pos;
  vec3 world=eye+ray;
  vec3 d=normalize(ray);
  float sun=max(0.,dot(light,d));
  float solar=smoothstep(-.045,.18,light.y);
  float lunar=smoothstep(.80,1.,night);
  vec3 color=lens(texture2D(frame,tc).rgb,z);
  vec3 b=texture2D(glare,tc).rgb;
  float distanceFog=length(ray)*density;
  float alto=1.-smoothstep(250.,990.,eye.y);
  float contact=ao(pos,z);
  if(z<farZ*.995){
    // Large, soft broken cloud banks cast shadows that drift with the wind.
    vec3 key=night>.8?moon:light;
    vec2 sky=(world.xz-key.xz*(world.y/max(.24,key.y)))*.0038-vec2(.0036,.0014)*time;
    float cover=.76*valueNoise(sky)+.24*valueNoise(sky*2.9);
    float shade=smoothstep(.51,.84,cover)*smoothstep(1.2,7.,world.y);
    color*=mix(vec3(1.),vec3(.54,.65,.78),shade*max(solar,.66*lunar));
    color*=mix(1.,contact,1.-smoothstep(240.,690.,z));
    float low=exp(-max(0.,world.y)*.014);
    float air=distanceFog*(.052+.41*distanceFog+.069*low*alto)*mix(1.,.81,dusk);
    float fog=1.-exp(-air*(1.+.38*cinema));
    float forward=pow(sun,5.);
    vec3 scatter=mix(vec3(.33,.516,.739),vec3(.62,.389,.30),dusk);
    scatter+=forward*mix(vec3(.16,.17,.10),vec3(.48,.21,.061),dusk);
    float moonGlow=pow(max(0.,dot(moon,d)),5.);
    scatter=mix(scatter,vec3(.024,.046,.097)+moonGlow*vec3(.022,.038,.061),night);
    // Filaments of warm valley mist in sheltered parts of the ground.
    vec2 field=(world.xz+time*vec2(1.15,.46))*.008;
    float mist=valueNoise(field)+.28*valueNoise(field*3.9);
    float banks=smoothstep(.29,.89,mist)*exp(-abs(world.y-16.)*.038);
    float groundFog=banks*alto*smoothstep(.19,.67,distanceFog)*.087;
    scatter=mix(scatter,vec3(.34,.495,.652),cinema*.42*(1.-night));
    color=mix(color,scatter,fog);
    vec3 vapor=mix(vec3(.77,.83,.84),vec3(1.,.56,.22),dusk);
    color=mix(color,mix(vapor,vec3(.062,.107,.197),night),groundFog);
  }
  if(solar>0.&&sunScreen.z>0.&&sun>.675){
    vec2 line=(sunScreen.xy-tc)*.025;
    float visibility=0.;
    for(int i=0;i<16;i++){
      vec2 sampleUV=tc+line*(float(i)+hash(gl_FragCoord.xy));
      visibility+=smoothstep(920.,min(2900.,farZ*.98),zAt(sampleUV));
    }
    color+=vec3(1.,.745,.39)*solar*visibility*(pow(sun,18.)*.007+pow(sun,96.)*.016);
  }
  color+=b*(.117+.061*dusk+.122*night);
  float grey=dot(color,vec3(.2126,.7152,.0722));
  color=mix(vec3(grey),color,1.055-.116*cinema);
  if(night>0.&&z<farZ*.995){
    float shade=1.-smoothstep(.002,.045,grey);
    color+=night*shade*vec3(.0023,.0033,.0056);
  }
  color*=mix(vec3(.87,.988,1.055),vec3(1.07,1.018,.953),smoothstep(.035,.37,grey));
  if(cinema>.5&&night<1.){
    vec3 grade=vec3(.957,.991,1.044);
    grade=mix(grade,vec3(1.016,1.007,.99),smoothstep(.13,.61,grey));
    color=mix(color,color*grade+vec3(.004,.005,.007),1.-night);
  }
  color+=vec3(.001,.0023,.0043);
  color*=1.045-.28*dot(tc-.5,tc-.5);
  gl_FragColor=vec4(max(vec3(.0),color),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb+=(hash(gl_FragCoord.xy)-.5)/255.;
}
`;
