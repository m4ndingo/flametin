/** A single dedicated module worker per selected scene. Ordinary raster/GPU
 * hosts may opt into asynchronous frame preparation. No Worker/constructor
 * support returns null; a running worker's failures surface, never silently
 * retry expensive generation on the UI thread. */
import {createFrameTransportReceiver} from './frame-preparation-transport.js';
import {createGpuPackBinding,assertGpuPackReply} from './gpu-preparation-binding.js';
import {rectLightAdvertised,denyRectLightPreview} from './rect-light-entry.js';
const ownedPackClients=new WeakMap();
/** Internal capability: renderer asks the exact selected client to generate
 * a fresh packed R result; no public consumer accepts externally supplied
 * scene buffers. WorkerClass injection remains a trusted test facility. */
export function requestFrameGpuPack(client,request,{signal}={}){
 const build=ownedPackClients.get(client);if(!build)return Promise.reject(Error('Cliente Worker R no autorizado por esta ruta'));
 return build(request,signal);
}
const abortError=(message='Preparación de fotograma cancelada')=>new DOMException(message,'AbortError');
export function createFramePreparation({WorkerClass=globalThis.Worker}={}){
 if(typeof WorkerClass!=='function')return null;
 let worker;try{worker=new WorkerClass(new URL('./frame-preparation-worker.js',import.meta.url),{type:'module',name:'cineforge-frame-preparation'});}catch{return null;}
 const receiver=createFrameTransportReceiver();
 let serial=0,closed=false,loadedFilm=null,loadedPackFilm=null,loadedModule=null,loadWarning=null,inflight=null,queued=null;
 function settle(req,success,value){
  if(!req||req.settled)return;req.settled=true;
  req.signal?.removeEventListener('abort',req.onAbort);
  (success?req.resolve:req.reject)(value);
 }
 function dispose(error=abortError()){
  if(closed)return;closed=true;settle(inflight,false,error);settle(queued,false,error);inflight=null;queued=null;
  receiver.clear();try{worker.terminate();}catch{}
 }
 function dispatch(req){
  if(closed){settle(req,false,abortError());return;}
  inflight=req;
  try{worker.postMessage({id:req.id,...req.payload});}catch(e){dispose(e);}
 }
 function drain(){if(!closed&&!inflight&&queued){const next=queued;queued=null;dispatch(next);}}
 function submit(payload,signal,validatePack=null){
  if(closed||signal?.aborted)return Promise.reject(abortError());
  if(payload.kind==='load'&&(loadedFilm||inflight||queued))return Promise.reject(Error('El trabajador ya tiene un proyecto'));
  if((payload.kind==='frame'||payload.kind==='pack-ordinary-r')&&!loadedFilm)return Promise.reject(Error('No hay proyecto preparado'));
  // Pack skips the raw delta stream and is not queueable. A competing
  // request must terminate/reopen the Worker rather than present a stale pack.
  if(inflight?.payload.kind==='pack-ordinary-r'){dispose(abortError('Pack R sustituido'));return Promise.reject(abortError('Pack R sustituido'));}
  if(payload.kind==='pack-ordinary-r'&&(inflight||queued))return Promise.reject(Error('Worker ocupado por otro fotograma; debe quedar libre antes de R'));
  return new Promise((resolve,reject)=>{
   const req={id:++serial,payload,signal,resolve,reject,settled:false,validatePack};
   req.onAbort=()=>{
    if(payload.kind==='load'||payload.kind==='pack-ordinary-r'){dispose(abortError());return;}
    if(queued===req)queued=null;
    // Keep an active frame's worker alive so its next delta remains valid.
    // dispose() is the hard cancellation for project switch/cancel.
    settle(req,false,abortError());
   };
   signal?.addEventListener('abort',req.onAbort,{once:true});
   if(inflight){
    if(queued)settle(queued,false,abortError('Fotograma sustituido'));
    if(inflight.payload.kind==='frame')settle(inflight,false,abortError('Fotograma sustituido'));
    queued=req;
   }else dispatch(req);
  });
 }
 worker.addEventListener('message',event=>{
  if(closed)return;const data=event.data,req=inflight;
  if(!req||!data||data.id!==req.id||typeof data.ok!=='boolean'){dispose(Error('Respuesta de trabajador inesperada'));return;}
  inflight=null;
  if(!data.ok){
   const e=Error(data.error||'Falló la preparación del fotograma');settle(req,false,e);
   // A selected module or transport may have partially advanced. Never
   // continue after error with an ambiguous frame/cache generation.
   dispose(e);return;
  }
  try{
   if(!data.value||typeof data.value!=='object')throw Error('Respuesta de fotograma inválida');
   if(req.payload.kind==='pack-ordinary-r'){
    if(!req.validatePack)throw Error('Respuesta R no autorizada');
    const value=req.validatePack(data.value);settle(req,true,value);drain();return;
   }
   const {wire,...value}=data.value,loading=req.payload.kind==='load';
   if(loading){
    const f=value.film;
    if(!f||typeof f.id!=='string'||typeof f.title!=='string'||!Number.isFinite(f.duration)||f.duration<=0||!Number.isFinite(f.fps)||f.fps<=0||typeof value.moduleName!=='string'||!Number.isFinite(value.time)||value.time<0||value.time>f.duration)throw Error('Metadatos de trabajador inválidos');
    if(rectLightAdvertised(f))throw Error('RectLight R: Worker metadata route unavailable');
    loadedFilm=f;loadedPackFilm=structuredClone(f);loadedModule=value.moduleName;loadWarning=value.warning;
   }else if(value.time!==Math.min(loadedFilm.duration,Math.max(0,req.payload.time)))throw Error('Cursor de trabajador no coincide');
   if(!!wire!==(loading?req.payload.prepareFrame!==false:true))throw Error('Fotograma de trabajador ausente o inesperado');
   if(wire){
    value.raw=receiver.unpack(wire);denyRectLightPreview(value.raw,loadedFilm);
    if(!value.raw||!Array.isArray(value.raw.objects))throw Error('Fotograma de trabajador inválido');
   }
   settle(req,true,value);drain();
  }catch(e){settle(req,false,e);dispose(e);}
 });
 const workerFailure=e=>{e.preventDefault?.();dispose(Error('Trabajador de fotogramas no disponible: '+(e.message||'error de módulo o comunicación')));};
 worker.addEventListener('error',workerFailure);worker.addEventListener('messageerror',workerFailure);
 const api={
  load(query,{defaultTime=0,prepareFrame=true,signal}={}){
   if(defaultTime!=='gpu'&&!Number.isFinite(defaultTime))throw TypeError('defaultTime debe ser numérico o gpu');
   return submit({kind:'load',query:new URLSearchParams(query).toString(),defaultTime,prepareFrame},signal);
  },
  frame(time,{signal}={}){if(!Number.isFinite(time))throw TypeError('Tiempo no finito');return submit({kind:'frame',time},signal);},
  dispose(){dispose();},
  get closed(){return closed;}
 };
 ownedPackClients.set(api,async(request,signal)=>{
   if(closed||signal?.aborted)throw abortError();
   if(!loadedFilm||loadWarning)throw Error('Selección Worker R no verificada');
   // Build and own the parameter snapshot synchronously before dispatch.
   const binding=createGpuPackBinding(loadedPackFilm,loadedModule,request);
   return submit({kind:'pack-ordinary-r',binding},signal,value=>assertGpuPackReply(value,binding,loadedPackFilm,loadedModule));
 });
 return api;
}
