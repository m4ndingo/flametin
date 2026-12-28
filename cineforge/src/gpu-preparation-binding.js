/** Private C68 research protocol for an exact, small, generation-bound R
 * request. Does not expose a consumer of arbitrary prepacked scene data. */
import {validateProjectParameters} from './project-parameters.js';
import {assertOrdinaryPackOptions,checkPreparedResult,outputBuffers,assertPackTimings} from './gpu-preparation-contract.js';
const fail=message=>{throw Error('Scene worker R pack: '+message);};
export const gpuPackProtocol='cineforge-scene-worker-ordinary-r-v1';
const own=(o,k)=>Object.hasOwn(o,k);
function assertSmallData(x){
 let count=0;const active=new WeakSet();
 function visit(o){
  if(o==null||['number','string','boolean','undefined'].includes(typeof o))return;
  if(typeof o!=='object')fail('non-data parameter');
  if(active.has(o))fail('cyclic parameter snapshot');active.add(o);
  const array=Array.isArray(o);
  if(Object.getPrototypeOf(o)!==(array?Array.prototype:Object.prototype))fail('non-plain parameter');
  const keys=Reflect.ownKeys(o);if((count+=keys.length)>30000)fail('parameter snapshot budget');
  if(array&&keys.length!==o.length+1)fail('sparse parameter array');
  for(const k of keys){if(array&&k==='length')continue;
   if(typeof k!=='string'||k==='__proto__'||(array&&(!/^(0|[1-9][0-9]*)$/.test(k)||Number(k)>=o.length)))fail('nonstandard parameter field');
   const d=Object.getOwnPropertyDescriptor(o,k);if(!d?.enumerable||!own(d,'value'))fail('accessor/hidden parameter field');visit(d.value);
  }
  active.delete(o);
 }
 visit(x);
}
function eq(a,b){
 if(Object.is(a,b))return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Object.getPrototypeOf(a)!==Object.getPrototypeOf(b))return false;
 const ka=Object.keys(a),kb=Object.keys(b);
 return ka.length===kb.length&&ka.every((k,i)=>k===kb[i]&&eq(a[k],b[k]));
}
/** Copy once before the async request. Named presets are irrelevant to the
 * applied frame; both A/B canonical values and active mode are retained. */
export function snapshotGpuPackParameters(parameters,projectId){
 assertSmallData(parameters);
 const p=validateProjectParameters(parameters,projectId??parameters?.projectId);
 return {...p,presets:{}};
}
function exactOwnData(o,keys){
 return o&&Object.getPrototypeOf(o)===Object.prototype&&Reflect.ownKeys(o).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(o,k);return d?.enumerable&&own(d,'value');});
}
export function assertGpuPackBinding(binding,film,moduleName){
 if(!exactOwnData(binding,['protocol','filmId','moduleName','time','parameters','options'])||binding.protocol!==gpuPackProtocol||binding.filmId!==film?.id||binding.moduleName!==moduleName||typeof moduleName!=='string'||!Number.isFinite(binding.time)||binding.time<0||binding.time>film.duration)fail('selection/scene cursor mismatch');
 if(film.hasSpotLight===true||film.hasVolumetricFog===true||'hasAreaLights' in film&&Object.getOwnPropertyDescriptor(film,'hasAreaLights')?.value!==false)fail('protected film metadata');
 const parameters=snapshotGpuPackParameters(binding.parameters,film.id);if(!eq(parameters,binding.parameters))fail('noncanonical parameter snapshot');
 const options=assertOrdinaryPackOptions(binding.options);if(options.traversalDetail==='stack-near-first')fail('prototype limited to ordinary compatible R');
 return {protocol:gpuPackProtocol,filmId:film.id,moduleName,time:binding.time,parameters,options};
}
export function createGpuPackBinding(film,moduleName,request){
 if(!exactOwnData(request,['time','parameters','width','height','traversalDetail']))fail('unsupported R request fields');
 const {time,parameters,width,height,traversalDetail}=request;
 return assertGpuPackBinding({protocol:gpuPackProtocol,filmId:film?.id,moduleName,time,parameters:snapshotGpuPackParameters(parameters,film?.id),options:{width,height,traversalDetail}},film,moduleName);
}
export function assertGpuPackReply(value,binding,film,moduleName){
 if(!exactOwnData(value,['time','binding','pack','resultBytes','timings'])||!eq(value.binding,binding)||value.time!==binding.time)fail('stale or different parameter/cursor reply');
 assertGpuPackBinding(value.binding,film,moduleName);
 checkPreparedResult(value.pack,binding.options);
 if(value.resultBytes!==outputBuffers(value.pack).reduce((n,b)=>n+b.byteLength,0))fail('packed byte accounting mismatch');
 assertPackTimings(value.timings,['frameMs','adjustMs']);
 for(const [k,v] of Object.entries(value.pack.timings))if(!Object.is(value.timings[k],v))fail('packed timing receipt mismatch');
 return value;
}
