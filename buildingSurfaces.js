import * as T from 'three';
import {pendingTexture} from './textures.js';

// The scanned grain runs up the V axis. Anchor both axes to local metres
// so adjacent boards do not all begin with the same knot at one corner.
export function boardUV(a,b,c,d,pitch=1){
  const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],u=d[0]-a[0],v=d[1]-a[1],w=d[2]-a[2];
  const width=Math.hypot(x,y,z),height=Math.hypot(u,v,w);
  const s=1/((width||1)*pitch),t=1/((height||1)*pitch);
  return [a,b,c,d].map(([X,Y,Z])=>{
    const across=(x*X+y*Y+z*Z)*s,along=(u*X+v*Y+w*Z)*t;
    return width>height?[along,across]:[across,along];
  });
}

// The priory already uses these two scans as full-size normals. Reuse the
// same GPU textures for pores and fibres elsewhere, without stamping tiny
// copies of the surrounding mortar lines or board joints onto every face.
const grainMaps=new Map();
export function buildingGrain(kind,wait){
  if(!grainMaps.has(kind)){
    const pending=[];
    const normal=pendingTexture('priory/'+kind+'-n.webp',{srgb:false,flipY:true,anisotropy:8},pending);
    grainMaps.set(kind,{normal,ready:pending[0]});
  }
  const entry=grainMaps.get(kind);
  wait.push(entry.ready);
  return entry.normal;
}

// Both bridge designs share the same paving scans, with stronger edge
// relief than the courts. One UV repeat is 3.48 m on the actual deck.
export function bridgeDeck(paving){
  const deck=paving.clone();
  deck.name='Architecture · bridge deck';
  deck.userData.paverDepth=.027/3.48;
  deck.normalScale.set(5.8,5.8);
  deck.roughness=.72;
  deck.aoMapIntensity=1.;
  deck.userData.detailStrength=.28;
  return deck;
}

// Use the co-registered occlusion scan to trace into mortar rather than
// drawing a second, artificial brick grid. Keep the original derivatives
// for filtering along the oblique lines of sight down a bridge.
const deckRelief=`
  vec2 deckDx=dFdx(vMapUv),deckDy=dFdy(vMapUv);
  vec2 deckUV=vMapUv;
  vec3 towardEye=normalize(vViewPosition);
  mat3 frame=getTangentFrame(-vViewPosition,normalize(vNormal),vMapUv);
  vec3 ray=towardEye*frame;
  float amount=(1.-smoothstep(6.,21.,length(vViewPosition)))*smoothstep(.08,.31,ray.z);
  if(amount>.001){
    vec2 stepUV=ray.xy/max(.3,ray.z)*paverDepth*amount;
    float above=0.;
    for(int i=0;i<=14;i++){
      float t=float(i)/14.;
      float sampleAO=textureGrad(aoMap,vMapUv-stepUV*t,deckDx,deckDy).r;
      float gap=1.-smoothstep(.755,.994,sampleAO)-t;
      if(gap<=0.){
        deckUV=vMapUv-stepUV*max(0.,t-(-gap)/14./max(.0001,above-gap));
        break;
      }
      above=gap;
    }
  }
  float deckAO=textureGrad(aoMap,deckUV,deckDx,deckDy).r;
  float joint=1.-smoothstep(.755,.994,deckAO);
  // One extra bevel across the worn lip, wide enough to survive the
  // temporal resolve. Offset by about 13 mm on either side of the texel.
  float deckFade=1.-smoothstep(10.,33.,length(vViewPosition));
  vec2 lip=vec2(0.);
  if(deckFade>.001){
    vec2 k=vec2(.0038,0.);
    lip.x=textureGrad(aoMap,deckUV-k.xy,deckDx,deckDy).r-textureGrad(aoMap,deckUV+k.xy,deckDx,deckDy).r;
    lip.y=textureGrad(aoMap,deckUV-k.yx,deckDx,deckDy).r-textureGrad(aoMap,deckUV+k.yx,deckDx,deckDy).r;
  }
  diffuseColor*=textureGrad(map,deckUV,deckDx,deckDy);
  diffuseColor.rgb*=1.-joint*.68;
`;

export class BuildingSurface extends T.MeshStandardMaterial{
  detail(normal,scale,strength){
    // Material.copy JSON-clones userData. Keep texture references out of
    // that step so the moving boats and the hall share the original maps.
    Object.defineProperty(this.userData,'detailNormal',{value:normal,configurable:true});
    this.userData.detailScale=scale;
    this.userData.detailStrength=strength;
    return this;
  }
  copy(source){
    super.copy(source);
    const {detailNormal,detailScale,detailStrength}=source.userData;
    if(detailNormal)this.detail(detailNormal,detailScale,detailStrength);
    return this;
  }
  customProgramCacheKey(){
    return super.customProgramCacheKey()+(this.userData.paverDepth?'-deck':'');
  }
  onBeforeCompile(shader){
    const {detailNormal,detailScale,detailStrength}=this.userData;
    if(!detailNormal)return;
    shader.uniforms.surfaceGrain={value:detailNormal};
    shader.uniforms.grainParams={value:new T.Vector2(detailScale,detailStrength)};
    shader.fragmentShader='uniform sampler2D surfaceGrain; uniform vec2 grainParams;\n'+
      shader.fragmentShader.replace('#include <normal_fragment_maps>',
        T.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',`
          vec2 grainUv=vNormalMapUv*grainParams.x+vec2(.42,.77);
          vec2 footprint=fwidth(grainUv);
          float weight=1.-smoothstep(.006,.033,max(footprint.x,footprint.y));
          mapN.xy+=grainParams.y*weight*(texture2D(surfaceGrain,grainUv).xy*2.-1.);
          mapN.xy*=normalScale;
        `));
    if(this.userData.paverDepth){
      shader.uniforms.paverDepth={value:this.userData.paverDepth};
      shader.fragmentShader='uniform float paverDepth;\n'+shader.fragmentShader
        .replace('#include <map_fragment>',deckRelief)
        .replaceAll('texture2D( normalMap, vNormalMapUv )','textureGrad(normalMap,deckUV,deckDx,deckDy)')
        .replace('vec2 grainUv=vNormalMapUv','vec2 grainUv=deckUV')
        .replace('mapN.xy*=normalScale;',`
          mapN.xy=mapN.xy*normalScale*mix(.50,1.,deckFade)+lip*(1.50*deckFade);
          mapN.xy*=inversesqrt(1.+.19*dot(mapN.xy,mapN.xy));
          // Broad skylight picks out the inward and outward faces of the lip.
          vec3 skyAxis=mat3(viewMatrix)*vec3(.66,.55,-.51);
          vec3 slant=normalize(frame*mapN)-frame[2];
          diffuseColor.rgb*=clamp(1.+.34*dot(slant,skyAxis),.64,1.25);
        `)
        .replace('#include <roughnessmap_fragment>',
          'float roughnessFactor=mix(roughness*textureGrad(roughnessMap,deckUV,deckDx,deckDy).g,.98,joint);')
        .replace('#include <aomap_fragment>',T.ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv ).r','deckAO'));
    }
  }
}
