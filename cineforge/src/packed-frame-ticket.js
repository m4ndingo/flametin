/** Private single-use handoff for an owned ordinary render pack.
 * No external buffer import: only a local authored frame can create a ticket.
 * Queue may decide cache hit before touching WebGPU. On miss renderer verifies
 * scope, exact traversal and canvas format, atomically consumes once. */
import {inspectPackInput,assertOrdinaryPackFrame} from './gpu-preparation-core.js';
import {buildEnergySubstrateScene} from './pbr-substrate-energy.js';
import {packGpuParams} from './webgpu-renderer.js';
import {buildBvhDirectionalEscapes,buildBvhEscapes,probePackedScene,probePixels} from './gpu-compat.js';
import {fingerprintPackedOrdinary} from './packed-frame-fingerprint.js';
const tickets=new WeakMap();
const abort=()=>new DOMException('Packed frame preparation cancelled','AbortError');
function fail(message){const e=new Error(message);e.name='PackedFingerprintUnsupportedError';e.code='fingerprint-unsupported';return e;}
function exactOptions(options,keys){return options&&Object.getPrototypeOf(options)===Object.prototype&&Reflect.ownKeys(options).every(k=>keys.includes(k)&&Object.hasOwn(Object.getOwnPropertyDescriptor(options,k)??{},'value'));}
/** Pure CPU, no adapter/context/encoder. Input snapshot is packed synchronously
 * before first await. Unsupported input refuses before any GPU work. */
export async function prepareOrdinaryFingerprint(frame,options={}){
 if(!exactOptions(options,['width','height','traversalDetail','format','scopeKey','signal']))throw fail('Unsupported packed fingerprint options');
 const {width,height,traversalDetail,format,scopeKey,signal=null}=options,start=performance.now();
 if(signal!==null&&!(signal instanceof AbortSignal))throw fail('Unsupported fingerprint AbortSignal');
 if(signal?.aborted)throw abort();
 if(![width,height].every(x=>Number.isSafeInteger(x)&&x>=1&&x<=8192)||
    !['directional-xz-ropes','escape-left-first'].includes(traversalDetail)||!['rgba8unorm','bgra8unorm'].includes(format)||typeof scopeKey!=='string'||!scopeKey.length||scopeKey.length>4096)throw fail('Unsupported packed fingerprint dimensions/profile');
 try{inspectPackInput(frame);assertOrdinaryPackFrame(frame);}catch(error){throw fail(String(error?.message??error));}
 const scene=buildEnergySubstrateScene(frame),params=packGpuParams(frame,width,height,scene.nodeCount);
 const escapes=traversalDetail==='directional-xz-ropes'?buildBvhDirectionalEscapes(scene.nodes,scene.nodeCount):buildBvhEscapes(scene.nodes,scene.nodeCount);
 const fingerprint=await fingerprintPackedOrdinary({scene,params,escapes,width,height,traversalDetail,format,scopeKey});
 if(signal?.aborted)throw abort();
 const ticket=Object.freeze({fingerprint,width,height,traversalDetail,format,scopeKey});
 tickets.set(ticket,{start,scene,params,escapes,width,height,traversalDetail});return ticket;
}
/** Only call after a lease has been granted. Hit path may discard immediately.
 * Any attempted consumption, even mismatch, destroys the one-time token. */
export function discardOrdinaryFingerprint(ticket){return tickets.delete(ticket);}
export function consumeOrdinaryFingerprint(ticket,{traversalDetail,format,scopeKey}){
 const pack=tickets.get(ticket);if(!pack)throw fail('Unknown, forged, revoked or consumed packed fingerprint ticket');
 tickets.delete(ticket);
 if(ticket.traversalDetail!==traversalDetail||ticket.format!==format||ticket.scopeKey!==scopeKey)throw fail('Packed fingerprint ticket scope mismatch');
 const {width,height}=pack;const expected=probePackedScene(pack.scene,pack.params,width,height);
 return {start:pack.start,pack:{...pack,expected,compactProbeBytes:probePixels(width,height).length*16}};
}
