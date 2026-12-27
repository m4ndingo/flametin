/** Module worker: one selected scene per lifetime, never a renderer or GL. */
import {createProjectCatalog,normalizeProjectTime} from './project-catalog.js';
import {assertFiniteDryFilmFrame,finiteDryRequest,createFiniteDryTicket} from './finite-dry-route.js';
import {createFrameTransportSender} from './frame-preparation-transport.js';
const catalog=createProjectCatalog(),sender=createFrameTransportSender({guardWorkerViews:true});
const now=()=>performance.now();
let film=null,busy=false;
function filmMetadata(f){
 const out={};
 for(const k of ['id','title','description','duration','fps','seed','resolution','hasLocalLights','hasVolumetricFog','hasClouds','hasWater','inventory','cues']){
  const d=Object.getOwnPropertyDescriptor(f,k);
  if(d){if(!Object.hasOwn(d,'value'))throw TypeError('Metadato de escena no transportable: '+k);out[k]=d.value;}
 }
 return structuredClone(out);
}
function prepare(time){
 const t=normalizeProjectTime(time,film),start=now();
 const raw=assertFiniteDryFilmFrame(film,film.frame(t));
 // Public finite profile source is checked BEFORE structured clone can
 // canonicalize descriptors. Untagged artistic shafts remain a separate route.
 // This is the same bounded authored dry admission, no GPU or packed scene.
 if(finiteDryRequest(raw))createFiniteDryTicket(raw,{mode:'P',film});
 const frameMs=now()-start,copyStart=now(),packed=sender.pack(raw),copyMs=now()-copyStart;
 return {time:t,wire:packed.wire,timings:{frameMs,copyMs,...packed.metrics},transfer:packed.transfer};
}
globalThis.addEventListener('message',async event=>{
 const {id,kind,query,defaultTime,prepareFrame,time}=event.data??{};
 if(!Number.isSafeInteger(id)||id<1||busy){globalThis.postMessage({id,ok:false,error:'Petición simultánea o inválida'});return;}
 busy=true;
 try{
  let result,transfer=[];
  if(kind==='load'){
   if(film)throw Error('El trabajador ya tiene un proyecto seleccionado');
   const start=now(),fallback=defaultTime==='gpu'?f=>f.id==='alta'?2.8:f.duration/3:defaultTime;
   const selected=await catalog.fromQuery(new URLSearchParams(query),{defaultTime:fallback});
   film=selected.film;
   const moduleMs=now()-start,metadata=filmMetadata(film);
   result={...selected,film:metadata,timings:{moduleMs}};
   if(prepareFrame!==false){const p=prepare(selected.time);transfer=p.transfer;result={...result,wire:p.wire,timings:{moduleMs,...p.timings}};}
  }else if(kind==='frame'){
   if(!film)throw Error('No hay proyecto seleccionado');
   const p=prepare(time);transfer=p.transfer;result={time:p.time,wire:p.wire,timings:p.timings};
  }else throw Error('Petición de fotograma desconocida');
  globalThis.postMessage({id,ok:true,value:result},transfer);
 }catch(e){globalThis.postMessage({id,ok:false,error:e?.message||String(e)});}
 finally{busy=false;}
});
