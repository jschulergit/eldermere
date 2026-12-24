import * as T from 'three';
import {pendingTexture} from './textures.js';
import {lightField} from './lamps.js';

export const pelts=new T.MeshStandardMaterial({vertexColors:true,roughness:.81,side:T.DoubleSide});
// A soft guard-hair pattern in bind space stays on the animal as it walks.
// Attenuate it before the footprint becomes smaller than a pixel.
pelts.onBeforeCompile=shader=>{
  shader.vertexShader='attribute float guardScale; varying vec3 coatPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n coatPoint = position * abs(guardScale);if(guardScale<0.)coatPoint.x-=6.;');
  shader.fragmentShader='varying vec3 coatPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec3 fur=vec3(coatPoint.x,coatPoint.y-.16*coatPoint.z,coatPoint.z)*vec3(205.,196.,39.);
    float w=1.-smoothstep(.4,2.5,length(fwidth(fur)));
    vec3 k=fract(floor(fur)*vec3(.11369,.13787,.10991));
    k+=dot(k,k.yzx+19.19);
    diffuseColor.rgb*=1.+w*.28*(fract((k.x+k.y)*k.z)-.5);
    // Fawn markings follow a continuous patch of shoulder and flank fur.
    if(coatPoint.x < -3.0){
      vec2 uv=coatPoint.zy*vec2(9.2,14.);
      uv.x+=floor(uv.y)*.41;
      vec2 spot=fract(uv)-.5;
      float delta=fract(sin(dot(floor(uv),vec2(35.1,83.4)))*2395.);
      float opacity=1.-smoothstep(.0,.26,length(spot+vec2(.0,(delta-.5)*.43)));
      float flank=smoothstep(.799,.906,coatPoint.y)*(1.-smoothstep(1.071,1.15,coatPoint.y));
      flank*=1.-smoothstep(.259,.475,coatPoint.z);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.83,.67,.45),flank*opacity*step(.15,delta));
    }
  `);
};
lightField(pelts);

// A 4096² field of directional guard hairs, brushed over a second finer
// undercoat. Coordinates live on the bind pose and travel with the skin.
// Rendering capabilities become available after the modules have loaded.
const map=pendingTexture('pelage.jpg',{flipY:true,anisotropy:6});
export const groomed=new T.MeshStandardMaterial({vertexColors:true,roughness:.79,side:T.DoubleSide});
groomed.userData.fibreField=map;
groomed.onBeforeCompile=s=>{
  s.uniforms.fibreField={value:map};
  s.vertexShader='attribute vec4 pelage; varying vec4 fleece;\n'+s.vertexShader.replace(
    '#include <begin_vertex>','#include <begin_vertex>\n fleece=pelage;');
  s.fragmentShader='varying vec4 fleece; uniform sampler2D fibreField;\n'+s.fragmentShader
    .replace('#include <color_fragment>',`
    #include <color_fragment>
    // Material zones are authored per island of the model.
    float zone=fleece.z;
    bool wet=zone>.5&&zone<1.5;
    bool ear=zone>1.5&&zone<2.5;
    bool horn=zone>2.5&&zone<3.5;
    bool hair=zone<.5||ear||zone>4.5;
    float grain=texture2D(fibreField,fleece.xy).r-.505;
    grain+=.62*(texture2D(fibreField,fleece.yx*.417+fleece.xy*vec2(1.79,.18)).r-.505);
    diffuseColor.rgb*=max(.4,1.+grain*(hair?1.53:horn?1.22:.22));
    `)
    .replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    roughnessFactor=wet?.132:zone>3.5&&zone<4.5?.48:horn?.63:clamp(.765-grain*.44,.52,.95);
    `)
    .replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    // Surface gradient over the skinned position. The mip chain attenuates
    // individual fibres before they shrink to sub-pixel features.
    vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition);
    vec3 a1=cross(dy,normal), a2=cross(normal,dx);
    float area=dot(dx,a1);
    float amplitude=horn?.0014:hair?.00054:.000075;
    vec3 grad=sign(area)*(dFdx(grain)*a1+dFdy(grain)*a2);
    normal=normalize(normal*max(1e-9,abs(area))-amplitude*grad);
    if(zone>4.5 && !gl_FrontFacing)normal=-normal;
    `)
    .replace('#include <opaque_fragment>',`
    vec3 coatView=normalize(vViewPosition);
    float rim=1.-max(0.,dot(coatView,normal));
    // Face-on fibres share their undercoat's response so that short tufts
    // read as a directional layer. Only the silhouette gets a bright rim.
    if(hair)outgoingLight*=vec3(.865,.868,.891);
    #if NUM_DIR_LIGHTS > 0
      vec3 coatSun=directionalLights[0].direction;
      vec3 key=directionalLights[0].color;
      float through=max(0.,-dot(coatSun,coatView));
      if(ear)outgoingLight+=vec3(.28,.048,.016)*key*(.34+.66*through)*max(0.,-dot(coatSun,normal));
      if(hair){
        float scatter=.039+.42*pow(through,2.)+.173*max(0.,dot(coatSun,normal));
        vec3 guard=sqrt(diffuseColor.rgb+vec3(.068,.044,.024));
        outgoingLight+=key*scatter*pow(rim,2.66)*guard*(zone>4.5?.91+.45*grain:.81+grain);
      }
      if(wet){
        vec3 reflectDir=reflect(-coatView,normal)*mat3(viewMatrix);
        float sky=smoothstep(.08,.32,reflectDir.y);
        outgoingLight+=key*vec3(.041,.062,.085)*(.23+rim*rim*1.3)*sky;
        outgoingLight+=key*vec3(.135,.111,.075)*pow(rim,4.)*(.22+through);
      }
    #endif
    #include <opaque_fragment>`);
};
lightField(groomed);
