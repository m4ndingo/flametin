import {denyVertexColorOffline} from './vertex-color-entry.js';
// Deterministic GPU export. No wall-clock MediaRecorder and no external muxer.
// VP8/VP9 WebM via WebCodecs; portable lossless ZIP fallback.
import {rectLightAdvertised,assertRectLightFilmFrame,denyRectLightOffline,RECT_OFFLINE_UNAVAILABLE} from './rect-light-entry.js';
import {prepareGpuAnimation} from './gpu-animation.js';
import {finiteDryAdvertised,denyFiniteDryOffline,assertFiniteDryFilmFrame} from './finite-dry-route.js';
const MiB=1024*1024, OUTPUT_LIMIT=1024*MiB, MAX_FRAMES=10000;
const utf8=new TextEncoder();
const concat=(parts)=>{const a=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let o=0;for(const p of parts){a.set(p,o);o+=p.length;}return a;};
const hex=(s)=>Uint8Array.from(s.match(/../g).map(x=>parseInt(x,16)));
function unsigned(n){let v=BigInt(n);if(v<0n)throw Error('negative EBML integer');let bytes=[];do{bytes.unshift(Number(v&255n));v>>=8n;}while(v);return Uint8Array.from(bytes);}
function vint(n){
 let v=BigInt(n);for(let len=1;len<=8;len++){
  const sentinel=1n<<BigInt(7*len);
  if(v<sentinel-1n){let x=v|sentinel,out=new Uint8Array(len);for(let i=len-1;i>=0;i--){out[i]=Number(x&255n);x>>=8n;}return out;}
 }
 throw Error('EBML element too large');
}
const el=(id,data)=>concat([hex(id),vint(data.length),data]);
const uint=(id,n)=>el(id,unsigned(n));
const str=(id,s)=>el(id,utf8.encode(s));
function float(id,n){const v=new Uint8Array(8);new DataView(v.buffer).setFloat64(0,n);return el(id,v);}
const master=(id,parts)=>el(id,concat(parts));
function elementHeader(id,len){return concat([hex(id),vint(len)]);}
/** VP8/VP9 WebM, millisecond time base with precise segment duration.
 * No seek head or cues: valid, sequentially playable and seekable by scanning.
 * Output chunks/cluster parts are retained without copying full final video.
 */
export class WebMMuxer{
 constructor({width,height,fps,duration,codec,limit=OUTPUT_LIMIT}){
  if(!['vp8','vp9'].includes(codec))throw Error('WebM requires VP8 or VP9');
  Object.assign(this,{width,height,fps,duration,codec,limit,clusters:[],cluster:null,total:0,count:0,last:-1});
 }
 addChunk(data,timestamp,keyframe=false){
  if(!(data instanceof Uint8Array)||!Number.isFinite(timestamp)||timestamp<0)throw Error('invalid encoded chunk');
  const ms=Math.round(timestamp/1000);
  if(ms<this.last)throw Error('encoder returned reordered timestamps (unsupported by this muxer)');
  if(this.count===0&&!keyframe)throw Error('first video sample is not a keyframe');
  if(!this.cluster||(keyframe&&ms-this.cluster.time>=1000)||ms-this.cluster.time>30000){
   this.flushCluster();const time=ms,items=[uint('E7',time)];this.cluster={time,items,size:items[0].length};
  }
  const rel=ms-this.cluster.time;
  if(rel>32767||rel< -32768)throw Error('WebM timecode out of range');
  const payload=new Uint8Array(4),v=new DataView(payload.buffer);
  payload[0]=0x81;v.setInt16(1,rel);payload[3]=keyframe?0x80:0;
  const h=elementHeader('A3',data.length+payload.length);
  const bytes=h.length+payload.length+data.length;
  this.total+=bytes;
  if(this.total>this.limit)throw Error('Límite de memoria de la exportación WebM. Reduce duración o resolución.');
  this.cluster.items.push(h,payload,data);this.cluster.size+=bytes;
  this.last=ms;this.count++;
 }
 flushCluster(){
  if(!this.cluster)return;
  const h=elementHeader('1F43B675',this.cluster.size);
  this.clusters.push({parts:[h,...this.cluster.items],size:h.length+this.cluster.size});this.cluster=null;
 }
 finish(){
  if(!this.count)throw Error('No encoded frames');
  this.flushCluster();
  const header=master('1A45DFA3',[uint('4286',1),uint('42F7',1),uint('42F2',4),uint('42F3',8),str('4282','webm'),uint('4287',4),uint('4285',2)]);
  const info=master('1549A966',[uint('2AD7B1',1000000),float('4489',this.duration*1000),str('4D80','CineForge'),str('5741','CineForge WebGPU')]);
  const video=master('E0',[uint('B0',this.width),uint('BA',this.height)]);
  const tracks=master('1654AE6B',[master('AE',[uint('D7',1),uint('73C5',1),uint('83',1),uint('9C',0),str('86',this.codec==='vp8'?'V_VP8':'V_VP9'),uint('23E383',Math.round(1e9/this.fps)),video])]);
  const size=info.length+tracks.length+this.clusters.reduce((n,x)=>n+x.size,0);
  return new Blob([header,elementHeader('18538067',size),info,tracks,...this.clusters.flatMap(x=>x.parts)],{type:'video/webm'});
 }
}
// ZIP32 store (PNG files are already compressed); standard CRC and UTF-8 filenames.
const CRC_TABLE=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes){let c=0xffffffff;for(let i=0;i<bytes.length;i++)c=CRC_TABLE[(c^bytes[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
export class StoreZip{
 constructor(limit=OUTPUT_LIMIT){this.parts=[];this.entries=[];this.offset=0;this.limit=limit;}
 async add(name,value){
  let blob=value instanceof Blob?value:new Blob([value]),bytes=new Uint8Array(await blob.arrayBuffer());
  const path=utf8.encode(name);if(path.length>65535||this.offset+bytes.length>this.limit)throw Error('Límite de ZIP alcanzado. Reduce duración o resolución.');
  const size=bytes.length,crc=crc32(bytes),local=new Uint8Array(30),v=new DataView(local.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,size,true);v.setUint32(22,size,true);v.setUint16(26,path.length,true);
  this.entries.push({path,crc,size,offset:this.offset});this.parts.push(local,path,blob);this.offset+=local.length+path.length+size;
 }
 finish(){
  const central=[];let total=0;
  for(const e of this.entries){
   const b=new Uint8Array(46),v=new DataView(b.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint16(14,33,true);v.setUint32(16,e.crc,true);v.setUint32(20,e.size,true);v.setUint32(24,e.size,true);v.setUint16(28,e.path.length,true);v.setUint32(42,e.offset,true);central.push(b,e.path);total+=b.length+e.path.length;
  }
  if(this.entries.length>65535||this.offset+total>0xffffffff)throw Error('ZIP32 size overflow');
  const end=new Uint8Array(22),v=new DataView(end.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,this.entries.length,true);v.setUint16(10,this.entries.length,true);v.setUint32(12,total,true);v.setUint32(16,this.offset,true);
  return new Blob([...this.parts,...central,end],{type:'application/zip'});
 }
}
function abortIf(signal){if(signal?.aborted)throw signal.reason??new DOMException('Exportación cancelada','AbortError');}
const now=()=>globalThis.performance?.now?.()??Date.now();
function yieldUI(){return new Promise(r=>setTimeout(r,0));}
function pngBlob(canvas){
 if(canvas.convertToBlob)return canvas.convertToBlob({type:'image/png'});
 if(canvas.toBlob)return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('No se pudo capturar PNG')),'image/png'));
 throw Error('Este canvas no admite capturas PNG.');
}
async function encoderConfig(width,height,fps){
 if(typeof globalThis.VideoEncoder==='undefined'||typeof globalThis.VideoFrame==='undefined')return null;
 const bitrate=Math.max(500000,Math.min(60000000,Math.round(width*height*fps*.14)));
 for(const [codec,name] of [['vp09.00.40.08','vp9'],['vp8','vp8']]){
  for(const hardwareAcceleration of ['prefer-hardware','no-preference']){
   const cfg={codec,width,height,framerate:fps,bitrate,hardwareAcceleration,latencyMode:'realtime'};
   try{const x=await VideoEncoder.isConfigSupported(cfg);if(x.supported)return {cfg:x.config,codec:name};}catch{}
  }
 }
 return null;
}
function validateOptions(film,start,duration,fps,width,height,samples){
 if(!film||typeof film.frame!=='function'||!Number.isFinite(start)||start<0||!Number.isFinite(duration)||duration<=0||!Number.isFinite(fps)||fps<=0||fps>120)throw Error('Intervalo o FPS no válido.');
 if(Number.isFinite(film.duration)&&start+duration>film.duration+1e-7)throw Error('La exportación excede la duración del film.');
 const n=Math.round(duration*fps);
 if(n<1||Math.abs(n-duration*fps)>1e-6)throw Error('Duración no alineada con FPS: elige un múltiplo de 1/FPS.');
 if(n>MAX_FRAMES||![width,height].every(x=>Number.isInteger(x)&&x>=2&&x<=4096)||width*height>16777216||!Number.isInteger(samples)||samples<1||samples>2048)throw Error('Dimensiones, muestras o cantidad de fotogramas fuera de límite.');
 return n;
}
/**
 * Export only the specified deterministic poses. The caller owns a dedicated
 * export renderer or must pause playback and restore its frame after completion.
 * Progress phase values: setup, render, finalize, done. Abort checked between
 * frames and sample batches; GPU work already submitted cannot be preempted.
 */
export async function exportGpuClip({renderer,film,start=0,duration=film.duration-start,fps=film.fps??24,width=1920,height=1080,samples=1,onProgress,signal,forceFrames=false,preferAnimation=true}={}){
 const frameCount=validateOptions(film,start,duration,fps,width,height,samples);
 const rectFailure=e=>/^(?:(?:RectLight|Rectangle) R:|Vertex RGB multiplier:)/.test(String(e?.message??e));
 if(rectLightAdvertised(film))throw Error(RECT_OFFLINE_UNAVAILABLE);
 if(finiteDryAdvertised(film))throw Error('Finite dry volume: animation/export not supported');
 if(!renderer||typeof renderer.setFrame!=='function'||typeof renderer.sample!=='function'||!renderer.canvas)throw Error('WebGpuRenderer no disponible para exportación.');
 const t0=now(), canvas=renderer.canvas;
 let animation=null,animationReason='',optimizedFrames=0,fullFrames=0,prepareMs=0;
 const animationMode=()=>optimizedFrames?(fullFrames?'mixed':'optimized'):'full';
 const progress=(phase,frame)=>onProgress?.({phase,frame,frameCount,elapsedMs:now()-t0,fraction:frame/frameCount,
   animationMode:animationMode(),animationReason,optimizedFrames,fullFrames,prepareMs});
 progress('setup',0);abortIf(signal);
 // Scan the exact requested pose times once. prepareGpuAnimation keeps only
 // immutable geometry plus dynamic capacity, rather than baking every frame.
 // If scanning/classification fails, the established truthful full-frame path
 // renders the same poses. No alternate scene, decimation, or sampling change.
 if(preferAnimation&&typeof renderer.setAnimationFrame==='function'){
  await yieldUI();abortIf(signal);const prepareStart=now();
  try{
   const candidate=await prepareGpuAnimation({film,start,count:frameCount,fps});
   if(candidate.optimized===true&&typeof candidate.update==='function'&&candidate.count===frameCount)animation={...candidate,frame(index){return denyRectLightOffline(assertRectLightFilmFrame(film,denyVertexColorOffline(candidate.frame(index),'GPU export animation')),film);},update(index){
     const checked=candidate.update(index);denyVertexColorOffline(checked.frame,'GPU export animation');denyRectLightOffline(assertRectLightFilmFrame(film,checked.frame),film);return checked;
   }};
   else animationReason=candidate.reason||'No hay geometría estática reutilizable.';
  }catch(e){abortIf(signal);if(e?.name==='AbortError'||rectFailure(e))throw e;animationReason=String(e?.message??e);}
  finally{prepareMs=now()-prepareStart;}
  abortIf(signal);progress('setup',0);
 }else animationReason=preferAnimation?'Renderizador sin actualización BVH estática/dinámica.':'Optimización desactivada.';

 let spec=forceFrames?null:await encoderConfig(width,height,fps),encoder=null,mux=null,zip=null,encoderError=null,done=0, format;
 abortIf(signal);
 if(spec){
  mux=new WebMMuxer({width,height,fps,duration,codec:spec.codec});
  try{
   encoder=new VideoEncoder({output(chunk){try{const bytes=new Uint8Array(chunk.byteLength);chunk.copyTo(bytes);mux.addChunk(bytes,chunk.timestamp,chunk.type==='key');}catch(e){encoderError=e;}},error(e){encoderError=e;}});
   encoder.configure(spec.cfg);format='webm';
  }catch(e){try{encoder?.close();}catch{}encoder=null;mux=null;spec=null;}
 }
 if(!encoder){zip=new StoreZip();format='png-zip';}
 try{
  for(let i=0;i<frameCount;i++){
   abortIf(signal);if(encoderError)throw encoderError;
   const t=start+i/fps;
   let usedOptimized=false,preparedByPlan=false;
   if(animation){
    try{
     await renderer.setAnimationFrame(animation,i,{width,height});preparedByPlan=true;
     // Renderer can deliver its own safe full-packed scene for this frame
     // after an invalidation. Do not retry that completed frame or continue
     // with stale static buffers.
     usedOptimized=renderer.info?.animationOptimized!==false;
     if(!usedOptimized){animationReason='Plan invalidado: reconstrucción completa exacta.';animation=null;}
    }catch(e){
     abortIf(signal);if(e?.name==='AbortError'||rectFailure(e))throw e;
     animationReason='Actualización BVH no disponible: '+String(e?.message??e);animation=null;
    }
   }
   if(!preparedByPlan)await renderer.setFrame(denyRectLightOffline(denyFiniteDryOffline(assertFiniteDryFilmFrame(film,assertRectLightFilmFrame(film,denyVertexColorOffline(film.frame(t),'GPU export')))),film),{width,height});
   abortIf(signal);
   if(usedOptimized)optimizedFrames++;else fullFrames++;

   // Bound GPU queue and allow cancellation between progressive batches.
   for(let j=0;j<samples;j+=8){abortIf(signal);await renderer.sample(Math.min(8,samples-j));}
   abortIf(signal);
   // Do not encode a sky-only driver failure as an ordinary finished movie.
   if(typeof renderer.verifyFrame==='function'){
    const check=await renderer.verifyFrame();
    if(check?.status!=='ok'&&check?.status!=='sky-only')throw Error('Fotograma '+(i+1)+' no verificado: '+(check?.reason??check?.status??'sin diagnóstico de geometría'));
   }
   abortIf(signal);
   // Retained output readback avoids capturing a cleared browser swapchain.
   const captureCanvas=typeof renderer.captureCanvas==='function'?await renderer.captureCanvas():canvas;
   abortIf(signal);
   if(encoder){
    const timestamp=Math.round(i*1e6/fps),next=Math.round((i+1)*1e6/fps);
    const frame=new VideoFrame(captureCanvas,{timestamp,duration:next-timestamp});
    try{encoder.encode(frame,{keyFrame:i===0||i%Math.max(1,Math.round(fps*2))===0});}finally{frame.close();}
    if(encoder.encodeQueueSize>=4||i%12===11)await encoder.flush();
    if(encoderError)throw encoderError;
   } else{
    await zip.add('frames/frame_'+String(i).padStart(6,'0')+'.png',await pngBlob(captureCanvas));
   }
   done=i+1;progress('render',done);await yieldUI();
  }
  abortIf(signal);progress('finalize',done);
  let blob;
  if(encoder){
   await encoder.flush();if(encoderError)throw encoderError;if(mux.count!==frameCount)throw Error('El encoder no devolvió todos los fotogramas: '+mux.count+'/'+frameCount);
   blob=mux.finish();
  } else{
   await zip.add('manifest.json',JSON.stringify({name:film.title??film.id,frameCount,start,duration,fps,width,height,samples,pattern:'frames/frame_%06d.png',firstFrame:0,timeFormula:'start + i/fps',render:'WebGPU deterministic',animationMode:animationMode(),optimizedFrames,fullFrames,prepareMs,animationReason,silent:true},null,2));
   blob=zip.finish();
  }
  abortIf(signal);progress('done',frameCount);
  const id=String(film.id??'film').replace(/[^a-zA-Z0-9_-]+/g,'-');
  return {blob,filename:id+'-'+width+'x'+height+'-'+fps+'fps.'+(format==='webm'?'webm':'zip'),frameCount,elapsedMs:now()-t0,format,codec:spec?.codec??null,fps,width,height,duration,samples,start,animationMode:animationMode(),optimizedFrames,fullFrames,prepareMs,animationReason};
 }finally{if(encoder&&encoder.state!=='closed')try{encoder.close();}catch{}}
}
