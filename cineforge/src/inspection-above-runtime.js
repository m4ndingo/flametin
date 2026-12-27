/** Above-water diagnostic only. The existing submerged runtime/program remains
 * independent. A real depth-tested opaque layer is rendered from the exact
 * main/transmission camera and the already established material/light state. */
import {mat4TRS,mat4TransformPoint} from './math.js';
import {waterOpticalCoefficients} from './water-optics.js';
import {createInspectionReceiverRuntime} from './inspection-receiver-runtime.js';
import {rasterInspectionAboveShaderSources} from './inspection-above-receiver-shader.js';

const COLOR_UNIT=9,DEPTH_UNIT=10,ABOVE_REACH=.65,CLIP_OFFSET=.38;

/** Conservative air eligibility: exactly one clear authored pool, finite
 * transformed surface, actual eye and target inside its exterior footprint,
 * eye strictly above the *highest* actual surface by the near-plane guard.
 * Exterior loop includes enclosed solid-contact holes only for high AIR eye;
 * never reclassify a below/at-interface point or change its camera medium. */
export function aboveInspectionDomain(frame){
 const camera=frame?.camera,eye=camera?.eye,target=camera?.target;
 if(camera?.freeInspection!==true||camera.medium!=='air'||frame.environment?.vacuum||
    !Array.isArray(eye)||!Array.isArray(target)||eye.length!==3||target.length!==3||
    ![...eye,...target].every(Number.isFinite))return {ok:false,reason:'Vista aérea fuera del dominio óptico'};
 const pools=(frame.objects??[]).filter(o=>o?.visible!==false&&o?.material?.kind==='water-clear-pool');
 if(pools.length!==1||!waterOpticalCoefficients(pools[0].material)||!Number.isFinite(pools[0].material.waterLevel))return {ok:false,reason:'Se necesita una única poza de agua clara'};
 const o=pools[0],positions=o.mesh?.positions,indices=o.mesh?.indices;
 const scale=typeof o.scale==='number'?Array(3).fill(o.scale):(o.scale??[1,1,1]);
 if(!positions?.length||positions.length%3||!indices?.length||indices.length%3||
    !Array.isArray(scale)||scale.length!==3||!scale.every(v=>Number.isFinite(v)&&Math.abs(v)>1e-8))return {ok:false,reason:'Superficie de agua fuera del dominio comprobado'};
 const M=mat4TRS(o.position??[0,0,0],o.rotation??[0,0,0],scale);
 const p=new Float64Array(positions.length);let maxY=-Infinity,minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(let i=0;i<positions.length;i+=3){
  const q=mat4TransformPoint(M,positions.subarray(i,i+3));if(!q.every(Number.isFinite))return {ok:false,reason:'Superficie de agua no válida'};
  p.set(q,i);maxY=Math.max(maxY,q[1]);minX=Math.min(minX,q[0]);maxX=Math.max(maxX,q[0]);minZ=Math.min(minZ,q[2]);maxZ=Math.max(maxZ,q[2]);
 }
 const margin=Math.max(.02,Number.isFinite(camera.near)?camera.near:.05);
 if(eye[1]-maxY<=margin)return {ok:false,reason:'Cerca de la interfaz: óptica original (ensayo fuera de dominio)'};
 const withinBox=q=>q[0]>minX+.001&&q[0]<maxX-.001&&q[2]>minZ+.001&&q[2]<maxZ-.001;
 if(!withinBox(eye)||!withinBox(target)||Math.hypot(...target.map((v,i)=>v-eye[i]))>4)return {ok:false,reason:'Fuera de la poza: óptica original'};
 // Direct actual triangle coverage is preferable. A camera over a solid
 // contact hole can still be provably in air using the exterior boundary.
 function covers(q){
  for(let i=0;i<indices.length;i+=3){
   const ia=indices[i]*3,ib=indices[i+1]*3,ic=indices[i+2]*3;if(ia<0||ib<0||ic<0||ia+2>=p.length||ib+2>=p.length||ic+2>=p.length)return false;
   const ax=p[ia],az=p[ia+2],bx=p[ib]-ax,bz=p[ib+2]-az,cx=p[ic]-ax,cz=p[ic+2]-az,dx=q[0]-ax,dz=q[2]-az,det=bx*cz-bz*cx;
   if(Math.abs(det)<1e-14)continue;
   const u=(dx*cz-dz*cx)/det,v=(bx*dz-bz*dx)/det;if(u>=-1e-9&&v>=-1e-9&&u+v<=1+1e-9)return true;
  }
  return false;
 }
 const eyeCovered=covers(eye),targetCovered=covers(target);
 if(!eyeCovered||!targetCovered){
  const counts=new Map();
  for(let i=0;i<indices.length;i+=3){
   const a=indices[i],b=indices[i+1],c=indices[i+2];
   if(![a,b,c].every(x=>Number.isInteger(x)&&x>=0&&x*3+2<p.length)||a===b||b===c||a===c)return {ok:false,reason:'Borde de la poza no válido'};
   for(const [u,v] of [[a,b],[b,c],[c,a]]){
    const l=Math.min(u,v),h=Math.max(u,v),k=l+':'+h,x=counts.get(k);if(x)x.count++;else counts.set(k,{l,h,count:1});
   }
  }
  const adjacent=new Map(),add=(a,b)=>{if(!adjacent.has(a))adjacent.set(a,[]);adjacent.get(a).push(b);};
  for(const {l,h,count} of counts.values()){
   if(count>2)return {ok:false,reason:'Borde de la poza no válido'};
   if(count===1){add(l,h);add(h,l);}
  }
  if(!adjacent.size||[...adjacent.values()].some(a=>a.length!==2))return {ok:false,reason:'Borde de la poza no verificable'};
  let largest=null,areaMax=0;const visited=new Set();
  for(const first of adjacent.keys()){
   if(visited.has(first))continue;
   const loop=[];let current=first,previous=-1;
   while(!visited.has(current)){
    visited.add(current);loop.push(current);const [a,b]=adjacent.get(current);const next=a===previous?b:a;previous=current;current=next;
   }
   if(current!==first||loop.length<3)return {ok:false,reason:'Borde de la poza no verificable'};
   let area=0;for(let i=0;i<loop.length;i++){const a=loop[i]*3,b=loop[(i+1)%loop.length]*3;area+=p[a]*p[b+2]-p[b]*p[a+2];}
   if(Math.abs(area)>areaMax){largest=loop;areaMax=Math.abs(area);}
  }
  if(!largest||areaMax<1e-8)return {ok:false,reason:'Borde de la poza no verificable'};
  function inside(q){let hit=false;for(let i=0;i<largest.length;i++){
   const a=largest[i]*3,b=largest[(i+1)%largest.length]*3,ax=p[a],az=p[a+2],bx=p[b],bz=p[b+2];
   if((az>q[2])!==(bz>q[2])&&q[0]<ax+(bx-ax)*(q[2]-az)/(bz-az))hit=!hit;
  }return hit;}
  if((!eyeCovered&&!inside(eye))||(!targetCovered&&!inside(target)))return {ok:false,reason:'Fuera de la poza: óptica original'};
 }
 return {ok:true,clearance:eye[1]-maxY,surfaceMax:maxY,contactHole:!eyeCovered};
}

export function createInspectionAboveRuntime(gl,{makeProgram,checkGl}){
 const base=createInspectionReceiverRuntime(gl,{makeProgram,checkGl,atlasUnderReach:ABOVE_REACH,shaderSources:rasterInspectionAboveShaderSources,highestTextureUnit:DEPTH_UNIT});
 let layer=null;
 const uniform=(prepared,set,name,type,value)=>set(prepared.program,name,type,value);
 function clearLayer(){
  if(!layer)return;
  for(const [unit,tex] of [[COLOR_UNIT,layer.color],[DEPTH_UNIT,layer.depth]]){
   gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,null);if(tex)gl.deleteTexture(tex);
  }
  if(layer.fbo)gl.deleteFramebuffer(layer.fbo);
  gl.activeTexture(gl.TEXTURE0);layer=null;
 }
 function prepare(frame,domain){
  const prepared=base.prepare(frame);
  prepared.kind='above';prepared.cut=prepared.atlas.surfaceMin-CLIP_OFFSET;
  prepared.stats.mode='above';prepared.stats.airClearance=domain.clearance;prepared.stats.contactHole=domain.contactHole;
  return prepared;
 }
 function ensureLayer(prepared,w,h){
  if(layer?.w===w&&layer?.h===h){prepared.stats.layerAllocationCalls=0;return;}
  clearLayer();layer={w,h,fbo:null,color:null,depth:null};
  try{
   layer.fbo=gl.createFramebuffer();layer.color=gl.createTexture();layer.depth=gl.createTexture();
   if(!layer.fbo||!layer.color||!layer.depth)throw Error('Receptor aéreo: no se pudo reservar la capa');
   const setup=(unit,texture,format,kind,type)=>{
    gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,format,w,h,0,kind,type,null);
    for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.NEAREST],[gl.TEXTURE_MAG_FILTER,gl.NEAREST],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
    if(unit===DEPTH_UNIT)gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.NONE);
    gl.bindTexture(gl.TEXTURE_2D,null);
   };
   setup(COLOR_UNIT,layer.color,gl.RGBA8,gl.RGBA,gl.UNSIGNED_BYTE);
   setup(DEPTH_UNIT,layer.depth,gl.DEPTH_COMPONENT24,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT);
   gl.bindFramebuffer(gl.FRAMEBUFFER,layer.fbo);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,layer.color,0);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,layer.depth,0);
   gl.drawBuffers([gl.COLOR_ATTACHMENT0]);gl.readBuffer(gl.COLOR_ATTACHMENT0);
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Receptor aéreo: framebuffer de capa incompleto');
   checkGl('reserva de capa profunda experimental');
   prepared.stats.layerAllocationCalls=1;
  }finally{gl.activeTexture(gl.TEXTURE0);}
 }
 function bind(prepared,set,{captureOnly=false}={}){
  if(!captureOnly)base.bind(prepared,set);
  else for(const [name,value] of [['uTraceAtlas',0],['uTraceWidth',0],['uMirrorDepth',0],['uMirrorDepthAvailable',0],['uMirrorDebug',0]])uniform(prepared,set,name,'i',value);
  for(const [name,type,value] of [['uAboveInspection','i',captureOnly?0:1],['uDeepCaptureClip','i',0],['uDeepAvailable','i',0],['uDeepDebug','i',0],['uDeepScene','i',0],['uDeepDepth','i',0],['uDeepCut','f',prepared.cut]])uniform(prepared,set,name,type,value);
 }
 function capture(prepared,{w,h,returnFramebuffer,draw,set}){
  const start=performance.now();
  // Only actual opaque geometry, same current program/uniforms, no extra
  // sky/shadow/depth-only pass. Never sample this attached color/depth.
  try{
   ensureLayer(prepared,w,h);
   gl.bindFramebuffer(gl.FRAMEBUFFER,layer.fbo);gl.viewport(0,0,w,h);
   uniform(prepared,set,'uDeepCaptureClip','i',1);
   gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
   draw();
   checkGl('dibujo de capa profunda experimental');
   prepared.layer=layer;prepared.stats.layerCapture=true;prepared.stats.layerBytes=w*h*8;
   prepared.stats.layerSubmitMs=performance.now()-start;
  }finally{
   uniform(prepared,set,'uDeepCaptureClip','i',0);
   gl.bindFramebuffer(gl.FRAMEBUFFER,returnFramebuffer);gl.viewport(0,0,w,h);gl.activeTexture(gl.TEXTURE0);
  }
 }
 function bindLayer(prepared,set){
  if(!prepared.layer)throw Error('Receptor aéreo: falta capa profunda');
  gl.activeTexture(gl.TEXTURE0+COLOR_UNIT);gl.bindTexture(gl.TEXTURE_2D,prepared.layer.color);
  gl.activeTexture(gl.TEXTURE0+DEPTH_UNIT);gl.bindTexture(gl.TEXTURE_2D,prepared.layer.depth);gl.activeTexture(gl.TEXTURE0);
  for(const [name,value] of [['uDeepAvailable',1],['uDeepScene',COLOR_UNIT],['uDeepDepth',DEPTH_UNIT]])uniform(prepared,set,name,'i',value);
 }
 function unbind(prepared,set,{captureOnly=false}={}){
  for(const [unit,name] of [[COLOR_UNIT,'uDeepScene'],[DEPTH_UNIT,'uDeepDepth']]){
   gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,null);uniform(prepared,set,name,'i',0);
  }
  gl.activeTexture(gl.TEXTURE0);
  uniform(prepared,set,'uDeepAvailable','i',0);uniform(prepared,set,'uAboveInspection','i',0);
  if(!captureOnly)base.unbind(prepared,set);
 }
 function release(options){clearLayer();base.release(options);}
 return {domain:aboveInspectionDomain,prepare,bind,capture,bindLayer,unbind,release,get program(){return base.program;},get texture(){return base.texture;},get layer(){return layer;}};
}
