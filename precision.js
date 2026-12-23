import * as T from 'three';
import {towns} from './routes.js';

// Test the actual attachment pair, not the vendor string or the canvas
// depth. Offscreen depth formats are independent of the default framebuffer.
export function selectBuffers(gl) {
  const floatColor=gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
  const clipControl=!!gl.getExtension('EXT_clip_control');
  const previous=[gl.getParameter(gl.FRAMEBUFFER_BINDING),gl.getParameter(gl.RENDERBUFFER_BINDING)];
  const fb=gl.createFramebuffer(),color=gl.createRenderbuffer(),depth=gl.createRenderbuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  try{
    function attach(buffer,slot,format){
      gl.bindRenderbuffer(gl.RENDERBUFFER,buffer);
      gl.renderbufferStorage(gl.RENDERBUFFER,format,8,8);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,slot,gl.RENDERBUFFER,buffer);
    }
    const samples=format=>Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES)||[]);
    for(const df of [gl.DEPTH_COMPONENT32F,gl.DEPTH_COMPONENT24]){
      for(const cf of (floatColor?[gl.RGBA16F,gl.RGBA8]:[gl.RGBA8])){
        attach(color,gl.COLOR_ATTACHMENT0,cf);
        attach(depth,gl.DEPTH_ATTACHMENT,df);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)continue;
        const hdr=cf===gl.RGBA16F,fp=df===gl.DEPTH_COMPONENT32F;
        const common=samples(cf).filter(s=>s<=4&&samples(df).includes(s));
        return {hdr,color:hdr?T.HalfFloatType:T.UnsignedByteType,depth:fp?T.FloatType:T.UnsignedIntType,
          bits:fp?'32F':'24',reversed:clipControl&&fp,msaa:Math.max(0,...common)};
      }
    }
    throw Error('The graphics driver cannot allocate a supported depth buffer.');
  }finally{
    gl.bindFramebuffer(gl.FRAMEBUFFER,previous[0]);gl.bindRenderbuffer(gl.RENDERBUFFER,previous[1]);
    gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(color);gl.deleteRenderbuffer(depth);
  }
}

// r180 normally initializes the reversed projection during the first draw.
// Set it before culling, extracting frusta, or deriving the mirror projection.
export function setDepthMode(camera,reversed){
  if(camera.reversedDepth===reversed)return;
  camera._reversedDepth=reversed;
  camera.updateProjectionMatrix();
}

export function cameraRange(camera,land,observing=false){
  const p=camera.position;
  const altitude=Math.max(0,p.y-Math.max(0,land.heightAt(p.x,p.z)));
  let town=Math.max(Math.abs(p.x+112)-72,Math.abs(p.z-56)-62,p.y-40);
  for(const t of towns)town=Math.min(town,Math.max(Math.abs(p.x-t.x)-32,Math.abs(p.z-t.z)-32,p.y-t.y-29));
  const castle=Math.max(Math.hypot(p.x+135,p.z+105)-53,p.y-117);
  const mill=Math.max(Math.hypot(p.x-170,p.z+23)-17,p.y-60);
  const tower=Math.max(Math.hypot(p.x-310,p.z-145)-15,p.y-89);
  const grove=Math.max(Math.hypot(p.x-119.78,p.z-6.24)-7,p.y-53);
  const inside=1-T.MathUtils.smoothstep(Math.min(town,castle,mill,tower,grove),0,14);
  const out=Math.min(16,.35+.012*altitude);
  camera.near=observing?.046:T.MathUtils.lerp(out,.095,inside);
  // Fit the far side of the entire island, even when flying over open sea.
  camera.far=Math.min(8200,Math.hypot(Math.abs(p.x)+1390,Math.abs(p.z)+1390,p.y)+1100+Math.min(p.y*.8,1700));
  camera.updateProjectionMatrix();
}
