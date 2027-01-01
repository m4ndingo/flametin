/** Explicit diagnostic-only GPU receiver cache. Loaded by the viewer on request,
 * never part of the authored frame, default shaders, or final GPU render. */
import {createInspectionReceiverAtlasBuilder} from './inspection-ray-receiver.js';
import {rasterInspectionReceiverShaderSources} from './inspection-receiver-shader.js';
const UNIT=7, MIRROR_UNIT=8, MAX_ATLAS_SIDE=1024; // At most 16 MiB RGBA32F in this experiment.

/** Row-based update plan compares exact u32 bits (including negative zero).
 * Coalesce small clean gaps to bound driver call overhead, then full subupload
 * if very fragmented. Same width can reuse common rows after height changes;
 * rows outside the active extent are never sampled and are refreshed on growth. */
export function inspectionAtlasDirtyRows(previous,next){
 if(!previous||previous.width!==next.width)return null;
 if(previous===next||previous.data===next.data)return [];
 const rowValues=next.width*4;
 const a=new Uint32Array(previous.data.buffer,previous.data.byteOffset,previous.data.length),b=new Uint32Array(next.data.buffer,next.data.byteOffset,next.data.length);
 const spans=[];
 for(let y=0;y<next.height;y++){
  const end=(y+1)*rowValues;let j=y*rowValues;for(;y<previous.height&&j<end&&a[j]===b[j];j++);if(j===end)continue;
  const last=spans.at(-1);if(last&&y-last.end<=2)last.end=y+1;else spans.push({start:y,end:y+1});
 }
 const touched=spans.reduce((sum,s)=>sum+s.end-s.start,0);
 return spans.length>8||touched>next.height*.85?[{start:0,end:next.height}]:spans;
}

export function createInspectionReceiverRuntime(gl,{makeProgram,checkGl,atlasUnderReach=.28,shaderSources=rasterInspectionReceiverShaderSources,highestTextureUnit=MIRROR_UNIT}){
 const makeBuilder=()=>createInspectionReceiverAtlasBuilder({underReach:atlasUnderReach});
 let builder=makeBuilder(),program=null,texture=null,uploaded=null,capacity=null,mirror=null;
 function release({disposeProgram=false}={}){
  if(texture){gl.activeTexture(gl.TEXTURE0+UNIT);gl.bindTexture(gl.TEXTURE_2D,null);gl.deleteTexture(texture);gl.activeTexture(gl.TEXTURE0);}
  if(mirror){gl.activeTexture(gl.TEXTURE0+MIRROR_UNIT);gl.bindTexture(gl.TEXTURE_2D,null);gl.deleteTexture(mirror.tex);gl.activeTexture(gl.TEXTURE0);mirror=null;}
  texture=null;uploaded=null;capacity=null;builder=makeBuilder();
  if(disposeProgram&&program){gl.deleteProgram(program.p);program=null;}
 }
 function prepare(frame){
  const begin=performance.now();
  const limit=Math.min(MAX_ATLAS_SIDE,gl.getParameter(gl.MAX_TEXTURE_SIZE));
  if(!(limit>0)||gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)<=highestTextureUnit)throw Error('Receptor experimental: límites de textura WebGL2 insuficientes');
  checkGl('antes del receptor experimental');
  let t=performance.now();const previous=uploaded,atlas=builder(frame,limit);const atlasBuildMs=performance.now()-t;
  if(!atlas||!atlas.triangleCount||!(atlas.data instanceof Float32Array)||atlas.data.length!==atlas.width*atlas.height*4)throw Error('Receptor experimental: atlas local fuera de presupuesto');
  let compileMs=0;
  if(!program){t=performance.now();const src=shaderSources();program=makeProgram(gl,src.VERTEX,src.FRAGMENT);compileMs=performance.now()-t;checkGl('compilación del receptor experimental');}
  const allocate=!capacity||capacity.width!==atlas.width||capacity.height<atlas.height;
  t=performance.now();const ranges=allocate?[{start:0,end:atlas.height}]:(inspectionAtlasDirtyRows(previous,atlas)??[{start:0,end:atlas.height}]),compareMs=performance.now()-t;
  let uploadCalls=0,uploadBytes=0,uploadSubmitMs=0,allocationCalls=0;
  if(allocate||ranges.length){
   t=performance.now();gl.activeTexture(gl.TEXTURE0+UNIT);
   try{
    const created=!texture;if(created){texture=gl.createTexture();if(!texture)throw Error('Receptor experimental: no se pudo reservar textura');}
    gl.bindTexture(gl.TEXTURE_2D,texture);
    if(created){for(const [parameter,value] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,parameter,value);}
    if(allocate||created){
     // Bounded 64-row growth amortizes minor changes in triangle count. GLSL
     // indexes only active offsets via texelFetch; padding is never sampled.
     capacity={width:atlas.width,height:Math.min(limit,Math.ceil(atlas.height/64)*64)};
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,capacity.width,capacity.height,0,gl.RGBA,gl.FLOAT,null);allocationCalls=1;
    }
    for(const {start,end} of ranges){const values=atlas.data.subarray(start*atlas.width*4,end*atlas.width*4);gl.texSubImage2D(gl.TEXTURE_2D,0,0,start,atlas.width,end-start,gl.RGBA,gl.FLOAT,values);uploadBytes+=values.byteLength;uploadCalls++;}
    checkGl('subida del receptor experimental');
    uploaded=atlas;uploadSubmitMs=performance.now()-t;
   }finally{gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);}
  }else uploaded=atlas; // identical data even if frame regenerated the mesh.
  return {program,atlas,stats:{state:'active',atlasBuildMs,compileMs,compareMs,uploadSubmitMs,allocationCalls,allocatedBytes:capacity.width*capacity.height*16,uploadCalls,uploadBytes,atlasBytes:atlas.data.byteLength,atlasReuse:previous===atlas,staticReused:atlas.staticReused,staticTriangles:atlas.staticTriangles,dynamicTriangles:atlas.dynamicTriangles,preparationMs:performance.now()-begin}};
 }
 // Reuse the actual mirror color pass's depth, with the original format.
 // Only the opt-in caller attaches this texture; ordinary reflection uses its
 // original shared renderbuffer. A finally restores that attachment even if
 // reflection drawing fails. No depth-only geometry pass or readback.
 function captureMirrorDepth(prepared,target,sharedDepth,w,h,draw){
  const start=performance.now(),allocate=!mirror||mirror.w!==w||mirror.h!==h;
  if(allocate){
   if(mirror){gl.deleteTexture(mirror.tex);mirror=null;}
   const tex=gl.createTexture();if(!tex)throw Error('Receptor experimental: no se pudo reservar profundidad del reflejo');
   mirror={tex,w,h};gl.activeTexture(gl.TEXTURE0+MIRROR_UNIT);
   try{
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,w,h,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
    for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.NONE);
    checkGl('reserva de profundidad del reflejo experimental');
   }finally{gl.bindTexture(gl.TEXTURE_2D,null);gl.activeTexture(gl.TEXTURE0);}
  }
  // Dedicated mirror depth will not be overwritten by the main/transmission
  // draw. It is not bound for sampling during the mirrored baseline draw.
  gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo);
  try{
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,mirror.tex,0);
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Receptor experimental: framebuffer de reflejo incompleto');
   checkGl('profundidad del reflejo experimental');
   prepared.stats.mirrorSetupMs=performance.now()-start;
   draw();
  }finally{
   gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,sharedDepth);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  }
  checkGl('captura del reflejo experimental');
  prepared.mirrorDepth=mirror.tex;prepared.stats.mirrorDepthBytes=w*h*4;prepared.stats.mirrorAllocationCalls=allocate?1:0;prepared.stats.mirrorDepthCapture=true;
 }
 function bind(prepared,uniform){
  const a=prepared.atlas;gl.activeTexture(gl.TEXTURE0+MIRROR_UNIT);gl.bindTexture(gl.TEXTURE_2D,prepared.mirrorDepth??null);gl.activeTexture(gl.TEXTURE0+UNIT);gl.bindTexture(gl.TEXTURE_2D,texture);gl.activeTexture(gl.TEXTURE0);
  for(const [name,type,value] of [['uTraceAtlas','i',UNIT],['uTraceWidth','i',a.width],['uTraceTriOffset','i',a.triOffset],['uTraceMatOffset','i',a.matOffset],['uTraceFocus','v',a.focus],['uTraceRadius','f',a.radius],['uTraceReach','f',a.reach],['uTraceUnderReach','f',a.underReach],['uTraceSurfaceMin','f',a.surfaceMin],['uMirrorDepth','i',prepared.mirrorDepth?MIRROR_UNIT:0],['uMirrorDepthAvailable','i',prepared.mirrorDepth?1:0],['uMirrorDebug','i',0]])uniform(prepared.program,name,type,value);
 }
 function unbind(prepared,uniform){uniform(prepared.program,'uMirrorDepthAvailable','i',0);uniform(prepared.program,'uMirrorDepth','i',0);for(const unit of [UNIT,MIRROR_UNIT]){gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,null);}gl.activeTexture(gl.TEXTURE0);}
 return {prepare,bind,unbind,release,captureMirrorDepth,get program(){return program;},get texture(){return texture;},get mirrorDepth(){return mirror?.tex??null;}};
}
