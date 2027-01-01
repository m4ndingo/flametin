import {denyVertexColorOffline} from './vertex-color-entry.js';
/** Module worker: one selected scene per lifetime, never a renderer or GL. */
import {createProjectCatalog,normalizeProjectTime} from './project-catalog.js';
import {assertFiniteDryFilmFrame,finiteDryRequest,createFiniteDryTicket} from './finite-dry-route.js';
import {rectLightAdvertised,assertRectLightFilmFrame,denyRectLightPreview} from './rect-light-entry.js';
import {createFrameTransportSender} from './frame-preparation-transport.js';
const catalog=createProjectCatalog(),sender=createFrameTransportSender({guardWorkerViews:true});
const now=()=>performance.now();
let film=null,filmModule=null,loadWarning=null,busy=false;
function filmMetadata(f){
 const out={};
 for(const k of ['id','title','description','duration','fps','seed','resolution','hasLocalLights','hasSpotLight','hasVolumetricFog','hasAreaLights','hasClouds','hasWater','inventory','cues']){
  const d=Object.getOwnPropertyDescriptor(f,k);
  if(d){if(!Object.hasOwn(d,'value'))throw TypeError('Metadato de escena no transportable: '+k);out[k]=d.value;}
 }
 return structuredClone(out);
}
function prepare(time){
 const t=normalizeProjectTime(time,film),start=now();
 const raw=denyRectLightPreview(assertFiniteDryFilmFrame(film,assertRectLightFilmFrame(film,denyVertexColorOffline(film.frame(t),'Worker Film frame'))),film);
 // Public finite profile source is checked BEFORE structured clone can
 // canonicalize descriptors. Untagged artistic shafts remain a separate route.
 // This is the same bounded authored dry admission, no GPU or packed scene.
 if(finiteDryRequest(raw))createFiniteDryTicket(raw,{mode:'P',film});
 const frameMs=now()-start,copyStart=now(),packed=sender.pack(raw),copyMs=now()-copyStart;
 return {time:t,wire:packed.wire,timings:{frameMs,copyMs,...packed.metrics},transfer:packed.transfer};
}
globalThis.addEventListener('message',async event=>{
 const {id,kind,query,defaultTime,prepareFrame,time,binding}=event.data??{};
 if(!Number.isSafeInteger(id)||id<1||busy){globalThis.postMessage({id,ok:false,error:'Petición simultánea o inválida'});return;}
 busy=true;
 try{
  let result,transfer=[];
  if(kind==='load'){
   if(film)throw Error('El trabajador ya tiene un proyecto seleccionado');
   const start=now(),fallback=defaultTime==='gpu'?f=>f.id==='alta'?2.8:f.duration/3:defaultTime;
   const selected=await catalog.fromQuery(new URLSearchParams(query),{defaultTime:fallback});
   film=selected.film;filmModule=selected.moduleName;loadWarning=selected.warning;
   if(rectLightAdvertised(film))throw Error('RectLight R: Worker route unavailable; use explicit local ordinary R still');
   const moduleMs=now()-start,metadata=filmMetadata(film);
   result={...selected,film:metadata,timings:{moduleMs}};
   if(prepareFrame!==false){const p=prepare(selected.time);transfer=p.transfer;result={...result,wire:p.wire,timings:{moduleMs,...p.timings}};}
  }else if(kind==='frame'){
   if(!film)throw Error('No hay proyecto seleccionado');
   const p=prepare(time);transfer=p.transfer;result={time:p.time,wire:p.wire,timings:p.timings};
  }else if(kind==='pack-ordinary-r'){
   // Lazy imports: P and ordinary raw frame preparation retain the C67
   // transport, with no GPU-pack import until an explicit R pack command.
   if(!film||loadWarning)throw Error('Selección Worker R no verificada');
   const {assertGpuPackBinding}=await import('./gpu-preparation-binding.js');
   const {inspectPackInput,assertOrdinaryPackFrame,prepareOrdinaryGpuFrame,outputBuffers}=await import('./gpu-preparation-core.js');
   const {applyProjectParameters}=await import('./project-parameters.js');
   const exact=assertGpuPackBinding(binding,film,filmModule),t=exact.time,start=now();
   const raw=denyRectLightPreview(assertFiniteDryFilmFrame(film,assertRectLightFilmFrame(film,denyVertexColorOffline(film.frame(t),'Worker Film frame'))),film);
   const frameMs=now()-start,adjustStart=now();
   // Guard the authored frame BEFORE applying adjustments; a protected route
   // must not be sanitized to become eligible. The final adjusted frame is
   // guarded again by the exact ordinary builder. No free camera in scope.
   inspectPackInput(raw);assertOrdinaryPackFrame(raw);
   const adjusted=denyRectLightPreview(assertFiniteDryFilmFrame(film,assertRectLightFilmFrame(film,applyProjectParameters(raw,exact.parameters))),film);
   const adjustMs=now()-adjustStart,pack=prepareOrdinaryGpuFrame(adjusted,exact.options);
   transfer=outputBuffers(pack);
   result={time:t,binding:exact,pack,resultBytes:transfer.reduce((n,b)=>n+b.byteLength,0),timings:{frameMs,adjustMs,...pack.timings}};
   // No wire/raw mesh transfer, and do not advance the prior frame delta
   // cache (a later raw P request still sees the preceding raw response).
  }else throw Error('Petición de fotograma desconocida');
  globalThis.postMessage({id,ok:true,value:result},transfer);
 }catch(e){globalThis.postMessage({id,ok:false,error:e?.message||String(e)});}
 finally{busy=false;}
});
