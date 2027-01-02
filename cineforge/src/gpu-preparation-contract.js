/** Isolated, CPU-only receiver contract for the ordinary R prep prototype. */
import {probePixels,cameraProbeKey} from './gpu-compat.js';
import {shelterScene} from './shelter-materials.js';
export const C68_PACK_TRIANGLE_CAP=350000,C68_PACK_OUTPUT_CAP_BYTES=96*1024*1024;
const supportedTraversals=['stack-near-first','escape-left-first','directional-xz-ropes'];
const bad=message=>{throw Error('CPU preparation prototype: '+message);};
const ownData=(v,keys)=>v&&Object.getPrototypeOf(v)===Object.prototype&&Reflect.ownKeys(v).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(v,k);return d?.enumerable&&Object.hasOwn(d,'value');});
const exactBuffer=b=>b&&Object.getPrototypeOf(b)===ArrayBuffer.prototype&&Reflect.ownKeys(b).length===0&&!b.resizable&&!b.detached&&b.byteLength>0;
const exactView=(v,ctor,bytes)=>v&&Object.getPrototypeOf(v)===ctor.prototype&&v.byteOffset===0&&v.byteLength===bytes&&exactBuffer(v.buffer)&&v.buffer.byteLength===bytes;
const nonnegative=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const timingFields=['guardMs','buildMs','paramsMs','escapesMs','probeMs','totalWorkerCpuMs'];
export function assertPackTimings(t,extra=[]){
 const keys=[...extra,...timingFields];
 if(!ownData(t,keys)||!keys.every(k=>nonnegative(t[k])))bad('invalid preparation timing fields');
}
export function assertOrdinaryPackOptions(options){
  if(!options||Object.getPrototypeOf(options)!==Object.prototype)bad('plain options required');
  if(Reflect.ownKeys(options).some(k=>!['width','height','traversalDetail'].includes(k)||!Object.hasOwn(Object.getOwnPropertyDescriptor(options,k)??{},'value')))bad('unsupported preparation route/options');
  const {width,height,traversalDetail}=options;
  if(![width,height].every(x=>Number.isSafeInteger(x)&&x>=1&&x<=4096)||!supportedTraversals.includes(traversalDetail))bad('invalid dimensions/traversal');
  return {width,height,traversalDetail};
}

/** Transfer *result* backing buffers, never frame buffers authored by caller.
 * A set preserves the shared parameter f32/u32 overlay and avoids duplicates. */
export function outputBuffers(result){
  const {scene,params,escapes,expected}=result;
  return [...new Set([scene.triangles.buffer,scene.nodes,scene.materials.buffer,params.f32.buffer,params.u32.buffer,params.postF32.buffer,escapes?.buffer,expected.indices.buffer,expected.hits.buffer].filter(Boolean))];
}

/** Shape + request binding checked on receiving realm. This is not a crypto
 * proof of untrusted workers or a replacement for GPU's compact-mask check. */
export function checkPreparedResult(value,options){
  const {width,height,traversalDetail}=assertOrdinaryPackOptions(options);
  if(!ownData(value,['width','height','traversalDetail','scene','params','escapes','expected','compactProbeBytes','input','timings'])||value.width!==width||value.height!==height||value.traversalDetail!==traversalDetail)bad('mismatched result configuration');
  const s=value.scene,p=value.params,e=value.expected,esc=value.escapes;
  const int=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
  if(!ownData(s,['triangles','nodes','materials','triangleCount','nodeCount','materialCount','buildMs','skippedDegenerate','maxDepth'])||!nonnegative(s.buildMs)||!int(s.skippedDegenerate,0,C68_PACK_TRIANGLE_CAP)||!int(s.maxDepth,0,s.nodeCount)||!int(s.triangleCount,1,C68_PACK_TRIANGLE_CAP)||!int(s.nodeCount,1,2*s.triangleCount-1)||!int(s.materialCount,1,500000)||
    !exactView(s.triangles,Float32Array,s.triangleCount*96)||
    !exactBuffer(s.nodes)||s.nodes.byteLength!==s.nodeCount*32||
    !exactView(s.materials,Float32Array,s.materialCount*32)||
    (s.materialFloatStride??8)!==8||s.materialModel!==undefined)bad('invalid packed geometry result');
  if(shelterScene(s))bad('invalid packed geometry result: Shelter materials require live P/R');
  if(!ownData(p,['f32','u32','postF32'])||!exactView(p.f32,Float32Array,448)||!exactView(p.u32,Uint32Array,448)||p.f32.buffer!==p.u32.buffer||
    !exactView(p.postF32,Float32Array,16)||p.atmosphereF32||p.lightingF32||p.u32[36]!==width||p.u32[37]!==height||p.u32[38]!==0||p.u32[39]!==s.nodeCount||p.f32[42]!==0||p.f32[43]!==0)bad('invalid packed parameters');
  const ropeStride=traversalDetail==='directional-xz-ropes'?4:traversalDetail==='escape-left-first'?1:0;
  if(ropeStride?!exactView(esc,Uint32Array,ropeStride*s.nodeCount*4):esc!==null)bad('invalid escape layout');
  const pi=probePixels(width,height);
  if(!ownData(e,['indices','hits','expectedHitPixels','key'])||!exactView(e.indices,Uint32Array,pi.length*4)||!exactView(e.hits,Uint8Array,pi.length)||!e.indices.every((v,i)=>v===pi[i])||
    !e.hits.every(v=>v===0||v===1)||e.expectedHitPixels!==e.hits.reduce((n,x)=>n+x,0)||e.key!==cameraProbeKey(p)||value.compactProbeBytes!==(ropeStride?pi.length*16:0))bad('invalid CPU compact mask');
  if(!ownData(value.input,['typedBackingBytes','typedBuffers','metadataFields'])||
    !int(value.input.typedBackingBytes,0,C68_PACK_OUTPUT_CAP_BYTES)||!int(value.input.typedBuffers,0,500000)||!int(value.input.metadataFields,1,500000))bad('invalid input budget receipt');
  assertPackTimings(value.timings);
  const outputs=outputBuffers(value);
  // Only f32/u32 may share a backing; no hidden or oversized transfers.
  if(outputs.length!==(ropeStride?8:7))bad('unexpected packed buffer alias');
  if(outputs.reduce((n,b)=>n+b.byteLength,0)>C68_PACK_OUTPUT_CAP_BYTES)bad('packed output exceeds explicit C68 96 MiB budget');
  return value;
}
