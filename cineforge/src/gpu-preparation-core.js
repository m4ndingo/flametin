import {denyVertexColorOffline} from './vertex-color-entry.js';
/** C67 research-only CPU preparation for the ordinary legacy ABI8 R path.
 * Nothing here uploads a scene, presents pixels, bypasses the renderer's
 * verification or changes protected route/camera/cache contracts. */
import {buildEnergySubstrateScene,energySubstrateFrameEnabled} from './pbr-substrate-energy.js';
import {clearcoatFrameEnabled} from './pbr-clearcoat-study.js';
import {packGpuParams} from './webgpu-renderer.js';
import {buildBvhEscapes,buildBvhDirectionalEscapes,probePackedScene,probePixels} from './gpu-compat.js';
import {assertOrdinaryPackOptions,C68_PACK_TRIANGLE_CAP,C68_PACK_OUTPUT_CAP_BYTES,outputBuffers} from './gpu-preparation-contract.js';
export {assertOrdinaryPackOptions,checkPreparedResult,outputBuffers} from './gpu-preparation-contract.js';
import {finiteDryRequest} from './finite-dry-route.js';
import {extendedLightingRequested} from './extended-lighting.js';
import {denseBloomRequested} from './bloom-gaussian.js';
import {atmosphereFrameEnabled} from './physical-atmosphere.js';
import {hasRectLightDescriptor} from './rect-light-route.js';
import {shelterFrame,shelterScene} from './shelter-materials.js';

const MAX_FRAME_INPUT_BYTES=96*1024*1024;
const typedPrototypes=new Set([Float32Array.prototype,Float64Array.prototype,Uint32Array.prototype,Uint16Array.prototype,Uint8Array.prototype,Int32Array.prototype]);
// Do not enumerate numeric indices on the UI thread; refuse overrides of
// built-in accessors/methods that the actual pack may read instead. Local
// authored data only, not a sandbox for hostile proxies/prototype pollution.
const typedPackMembers=['buffer','byteLength','byteOffset','length','subarray','slice','every','some','map','values','entries','keys','set','constructor',Symbol.iterator];
const bad=message=>{throw Error('CPU preparation prototype: '+message);};

/** Reject unusual host input before structured clone can silently lose
 * descriptors or invoke ordinary getters. Only locally authored, plain-data
 * frames; no SharedArrayBuffer, detached/resizable inputs, custom prototypes,
 * symbols, hidden fields or sparse arrays. Typed-array element storage is
 * inspected by the exact engine pack, not enumerated on the UI thread. */
export function inspectPackInput(frame){
  const seen=new WeakSet(),active=new WeakSet(),buffers=new Set();let bytes=0,records=0;
  function visit(v){
    if(v===null||typeof v==='undefined'||typeof v==='number'||typeof v==='boolean'||typeof v==='string')return;
    if(typeof v!=='object')bad('non-plain frame value');
    if(active.has(v))bad('cyclic frame');if(seen.has(v))return;seen.add(v);
    if(ArrayBuffer.isView(v)){
      if(!typedPrototypes.has(Object.getPrototypeOf(v))||typedPackMembers.some(k=>Object.hasOwn(v,k)))bad('unsupported typed-view prototype/override');
      const b=v.buffer;
      if(Object.getPrototypeOf(b)!==ArrayBuffer.prototype||Reflect.ownKeys(b).length||b.resizable||b.detached||b.byteLength===0)bad('unsupported/shared/detached input buffer');
      if(!buffers.has(b)){buffers.add(b);bytes+=b.byteLength;if(bytes>MAX_FRAME_INPUT_BYTES)bad('frame input exceeds 96 MiB');}
      return;
    }
    const array=Array.isArray(v),proto=Object.getPrototypeOf(v);
    if((array&&proto!==Array.prototype)||(!array&&proto!==Object.prototype))bad('non-plain frame object');
    active.add(v);
    const keys=Reflect.ownKeys(v);
    if(array&&keys.length!==v.length+1)bad('sparse/nonstandard frame array');
    // Avoid unbounded traversal of pathological descriptor input. Actual scene
    // geometry uses typed arrays and does not approach this metadata cap.
    if((records+=keys.length)>500000)bad('metadata field budget exceeded');
    for(const k of keys){
      if(array&&k==='length')continue;
      if(typeof k!=='string')bad('symbol frame field');
      if(array&&(!/^(0|[1-9][0-9]*)$/.test(k)||Number(k)>=v.length))bad('nonstandard array property');
      const d=Object.getOwnPropertyDescriptor(v,k);
      if(!d?.enumerable||!Object.hasOwn(d,'value'))bad('hidden/accessor frame field');
      visit(d.value);
    }
    active.delete(v);
  }
  visit(frame);
  if(!Array.isArray(frame?.objects)||!frame.objects.length)bad('frame.objects required');
  return {typedBackingBytes:bytes,typedBuffers:buffers.size,metadataFields:records};
}

/** Require the exact legacy authored-camera path. Conservative exclusion of
 * any protected route; no attempt to clone opaque finite/guided receipts. */
export function assertOrdinaryPackFrame(frame){
  denyVertexColorOffline(frame,'Worker packed frame');
  // Authored Shelter validation belongs to the live/dedicated dry paths.
  // ABI8 packing is lossy for local-coordinate and optical authoring tags.
  if(shelterFrame(frame))bad('outside ordinary legacy authored-camera ABI8 scope: Shelter materials require live P/R');
  if(hasRectLightDescriptor(frame)||finiteDryRequest(frame)||extendedLightingRequested(frame)||Object.hasOwn(frame,'spotLight')||
    denseBloomRequested(frame.environment)||atmosphereFrameEnabled(frame)||energySubstrateFrameEnabled(frame)||clearcoatFrameEnabled(frame)||
    frame.camera?.guidedEntrancePort||frame.camera?.guidedEntrancePortCertificate||frame.camera?.freeInspection===true||frame.camera?.medium==='auto-inspection'||
    frame.camera?.shutter||(frame.camera?.aperture??0)>0)bad('outside ordinary legacy authored-camera ABI8 scope');
}

/** Exact same builders as renderer ordinary setFrame + #uploadScene. */
export function prepareOrdinaryGpuFrame(frame,options){
  const {width,height,traversalDetail}=assertOrdinaryPackOptions(options),start=performance.now();
  const input=inspectPackInput(frame);assertOrdinaryPackFrame(frame);
  const checked=performance.now(),scene=buildEnergySubstrateScene(frame,{maxTriangles:C68_PACK_TRIANGLE_CAP}),built=performance.now();
  if((scene.materialFloatStride??8)!==8||scene.materialModel!==undefined||shelterScene(scene))bad('nonlegacy material ABI or Shelter materials');
  const params=packGpuParams(frame,width,height,scene.nodeCount),paramEnd=performance.now();
  if(params.f32.byteLength!==448||params.postF32.byteLength!==16||params.atmosphereF32||params.lightingF32)bad('nonlegacy uniform ABI');
  const escapes=traversalDetail==='directional-xz-ropes'?buildBvhDirectionalEscapes(scene.nodes,scene.nodeCount):traversalDetail==='escape-left-first'?buildBvhEscapes(scene.nodes,scene.nodeCount):null;
  const ropesEnd=performance.now(),expected=probePackedScene(scene,params,width,height),done=performance.now();
  const result={width,height,traversalDetail,scene,params,escapes,expected,compactProbeBytes:escapes?probePixels(width,height).length*16:0,
    input,timings:{guardMs:checked-start,buildMs:built-checked,paramsMs:paramEnd-built,escapesMs:ropesEnd-paramEnd,probeMs:done-ropesEnd,totalWorkerCpuMs:done-start}};
  if(outputBuffers(result).reduce((n,b)=>n+b.byteLength,0)>C68_PACK_OUTPUT_CAP_BYTES)bad('packed output exceeds explicit C68 96 MiB budget');
  return result;
}

