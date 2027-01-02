import {specializeShelterDry} from './shelter-dry-domain.js';
import {shelterFrame,shelterTrace,assertShelterLiveFrame,assertShelterLiveScene} from './shelter-materials.js';
import {resolveRectLightRoute,appendRectLightParams,assertRectLightPair,assertNoAuthoredRectTag} from './rect-light-route.js';
import {makeRectTraceWGSL} from './rect-light-wgsl.js';
import { buildGpuScene } from './gpu-scene.js';
import {vertexColorMultiplierRoute,vertexColorNeedsShader} from './vertex-color-multiplier.js';
import {makeVertexColorMultiplierTraceWGSL} from './vertex-color-multiplier-wgsl.js';
import {hasAuthoredVertexColor,vertexColorOptIn,assertPlainVertexColorOptions,denyVertexColorOffline} from './vertex-color-entry.js';
import {requestFrameGpuPack} from './frame-preparation.js';
import {snapshotGpuPackParameters} from './gpu-preparation-binding.js';
import {parameterSettingsKey} from './project-parameters.js';
import {atmosphereFrameEnabled,packAtmosphere} from './physical-atmosphere.js';
import {atmosphereTraceWGSL} from './physical-atmosphere-wgsl.js';
import {clearcoatFrameEnabled,clearcoatTraceWGSL} from './pbr-clearcoat-study.js';
import {buildEnergySubstrateScene,energySubstrateFrameEnabled,energySubstrateTraceWGSL,ENERGY_SUBSTRATE_MODEL} from './pbr-substrate-energy.js';
import {cloudUniforms} from './clouds.js';
import {toneMapUniforms} from './tone-map.js';
import {bloomUniforms} from './bloom.js';
import {denseBloomRequested,packDenseBloom,denseBloomComputeWGSL,denseBloomPresentWGSL,denseBloomDispatch} from './bloom-gaussian.js';
import {vacuumUniforms} from './vacuum.js';
import {causticUniforms} from './caustics.js';
import {extendedLightingRequested,extendedLightingRoute,packExtendedLighting,assertExtendedPackedScene} from './extended-lighting.js';
import {extendedLightingTraceWGSL} from './extended-lighting-wgsl.js';
import {finiteDryRequest,createFiniteDryTicket,prepareFiniteDryTicket,consumeFiniteDryPrepared,denyFiniteDryOffline} from './finite-dry-route.js';
import {finiteVolumeTraceWGSL} from './finite-medium-local-wgsl.js';
import {clearWaterCamera,waterOpticalCoefficients} from './water-optics.js';
import {validatePointLights,MAX_POINT_LIGHTS} from './engine.js';
import { traceWGSL, traceCompatibilityWGSL, traceDirectionalCompatibilityWGSL, presentWGSL } from './webgpu-shaders.js';
import {buildBvhEscapes,buildBvhDirectionalEscapes,chooseGpuTraversal,probePackedScene,probePixels,cameraProbeKey,compareFirstHitProbe} from './gpu-compat.js';
import { vec3Normalize, vec3Cross, vec3Sub } from './math.js';
import {GUIDED_CONTRACT,CAPABILITY,guidedTraceWGSL,makeGuidedPipelines,GuidedField,assertPackedGuided} from './guided-dome-runtime.js';

const DRY_DOMAIN_TOKEN=Symbol('private dry material factory');
export const DRY_DOMAIN_PROFILE='cineforge-dry-material-domain-v1';
function dryOwnOptions(value,keys){
 if(!value||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).some(k=>!keys.includes(k)||!Object.hasOwn(Object.getOwnPropertyDescriptor(value,k)??{},'value')))throw Error('Dry domain requires plain own-data options');
}
// The dedicated route packs all authored input synchronously from a plain,
// acyclic snapshot before invoking status callbacks or yielding to GPU work.
function assertDryAuthored(frame){
 const seen=new WeakSet(),active=new WeakSet(),typed=new Set([Float32Array.prototype,Float64Array.prototype,Uint32Array.prototype,Uint16Array.prototype,Uint8Array.prototype,Int32Array.prototype,Int16Array.prototype,Int8Array.prototype,Uint8ClampedArray.prototype]);
 let fields=0,bytes=0;const buffers=new Set();
 const walk=v=>{
  if(v===null||typeof v==='undefined'||['string','number','boolean'].includes(typeof v))return;
  if(typeof v!=='object'||active.has(v))throw Error('Dry domain requires plain acyclic authored data');
  if(seen.has(v))return;seen.add(v);
  if(ArrayBuffer.isView(v)||v instanceof ArrayBuffer){
   if(ArrayBuffer.isView(v)&&(!typed.has(Object.getPrototypeOf(v))||['buffer','byteLength','byteOffset','length','subarray','slice','every','some','map','values','entries','keys','set','constructor',Symbol.iterator].some(k=>Object.hasOwn(v,k))))throw Error('Dry domain unsupported typed view');
   const b=ArrayBuffer.isView(v)?v.buffer:v;
   if(Object.getPrototypeOf(b)!==ArrayBuffer.prototype||Reflect.ownKeys(b).length||b.resizable||b.detached||!b.byteLength)throw Error('Dry domain unsupported shared or detached buffer');
   if(!buffers.has(b)){buffers.add(b);bytes+=b.byteLength;if(bytes>96*1024*1024)throw Error('Dry domain authored byte budget');}
   return;
  }
  const array=Array.isArray(v),keys=Reflect.ownKeys(v);
  if(Object.getPrototypeOf(v)!==(array?Array.prototype:Object.prototype)||array&&keys.length!==v.length+1||(fields+=keys.length)>500000)throw Error('Dry domain authored shape/budget');
  active.add(v);for(const k of keys){if(array&&k==='length')continue;
   if(typeof k!=='string'||array&&(!/^(0|[1-9][0-9]*)$/.test(k)||Number(k)>=v.length))throw Error('Dry domain invalid authored key');
   const d=Object.getOwnPropertyDescriptor(v,k);if(!d?.enumerable||!Object.hasOwn(d,'value'))throw Error('Dry domain own-data fields required');walk(d.value);
  }active.delete(v);
 };walk(frame);
}
async function dryDigest(value){
 const bytes=typeof value==='string'?new TextEncoder().encode(value):ArrayBuffer.isView(value)?new Uint8Array(value.buffer,value.byteOffset,value.byteLength):value instanceof ArrayBuffer?new Uint8Array(value):null;
 if(!bytes||!bytes.byteLength||typeof value!=='string'&&bytes.byteLength!==value.byteLength)throw Error('Dry domain requires nonempty exact bytes');
 const h=await crypto.subtle.digest('SHA-256',bytes);return Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,'0')).join('');
}
const finite=(v,f)=>Number.isFinite(v)?v:f;
const vec=(v,f)=>Array.isArray(v)||ArrayBuffer.isView(v)?[0,1,2].map(i=>finite(v[i],f[i])):f;
const linear=(c)=>c.map(x=>Math.max(0,x));
const srgb=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const byteSize=n=>Math.max(32,Math.ceil(n/4)*4);
const usage=()=>globalThis.GPUBufferUsage;
export const GPU_DIAGNOSTIC_AUX_LAYERS=6;
export class ShaderCompilationError extends Error {
  constructor(message,route){super('Compilación WGSL ('+route+'): '+message);this.name='ShaderCompilationError';this.route=route;}
}
const now=()=>globalThis.performance?.now()??Date.now();
const packedBytes=value=>value instanceof ArrayBuffer?new Uint8Array(value):new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
const packedExact=(a,b)=>{if(!a||!b||a.byteLength!==b.byteLength)return false;const x=packedBytes(a),y=packedBytes(b);return x.every((v,i)=>v===y[i]);};
// The old triangle e1.w lane is zero in every stock scene. Reject an
// orphaned tag even when a caller strips the explicit Rect scene marker.
const hasRectPackedTag=scene=>{const a=scene?.triangles;if(a instanceof Float32Array)for(let i=7;i<a.length;i+=24)if(a[i]!==0)return true;return false;};
const packedSceneExact=(a,b)=>!!a&&!!b&&a.nodeCount===b.nodeCount&&a.triangleCount===b.triangleCount&&a.materialCount===b.materialCount&&(a.materialFloatStride??8)===(b.materialFloatStride??8)&&a.materialModel===b.materialModel&&packedExact(a.triangles,b.triangles)&&packedExact(a.nodes,b.nodes)&&packedExact(a.materials,b.materials);
const MOBILE_SCHEDULES=Object.freeze({safe:Object.freeze({tileSize:128,tileBatch:1,postTileBatch:1}),balanced:Object.freeze({tileSize:256,tileBatch:2,postTileBatch:2})});
function* renderTiles(width,height,size=128){
  for(let y=0;y<height;y+=size)for(let x=0;x<width;x+=size)yield {x,y,width:Math.min(size,width-x),height:Math.min(size,height-y)};
}

// Exact public legacy prefix. Finite path validates and owns the frame before using this pure packer.
function packGpuParamsPrefix(frame,width,height,nodeCount){
    // Keep original 448-byte Params ABI (44 floats + header + 8 legacy light slots) unchanged.
    // Extended lights (up to 16, spotlights) and volumetrics pack into a separate lightingF32 uniform.
    const LEGACY_SLOTS=8;
    const p=new Float32Array(48+LEGACY_SLOTS*8);
    const u=new Uint32Array(p.buffer);
    const set=(i,v,w)=>p.set([...v,w],i*4);
    const c=frame.camera??{};
    const eye=vec(c.eye,[0,3,7]),target=vec(c.target,[0,0,0]);
    const f=vec3Normalize(vec3Sub(target,eye));
    if(!Math.hypot(...f))throw new Error('Camera eye and target must differ');
    let r=vec3Normalize(vec3Cross(f,c.freeInspection===true&&Math.abs(f[1])>.98?[0,0,1]:[0,1,0]));
    if(Math.hypot(...r)<0.001)r=vec3Normalize(vec3Cross(f,[0,0,1]));
    const up=vec3Cross(r,f);
    const vf=Math.tan(Math.max(1,Math.min(175,finite(c.fov,38)))*Math.PI/360);
    const sun=frame.sun??{},env=frame.environment??{};
    let d=vec3Normalize(vec(sun.direction,[0.3,1,0.2]));if(!Math.hypot(...d))d=[0,1,0];
    // Exact viewing frustum for an explicit imported free pose, including
    // low-resolution diagnostic/preview buffers whose integer ratio is rounded.
    const inspectionAspect=c.freeInspection===true&&Number.isFinite(c.freeInspectionAspect)&&c.freeInspectionAspect>=1/2048&&c.freeInspectionAspect<=2048?c.freeInspectionAspect:null;
    set(0,eye,0);set(1,f,inspectionAspect===null?vf*width/height:vf*inspectionAspect);set(2,r,0);set(3,up,vf);
    set(4,d,Math.max(0,finite(sun.intensity,1.2))*2.2);
    set(5,linear(vec(sun.color,[1,.86,.66])),0);
    set(6,linear(vec(env.skyTop,[.16,.27,.42])),0);
    set(7,linear(vec(env.skyHorizon,[.46,.40,.34])),0);
    set(8,linear(vec(env.fogColor,[.48,.42,.37])),Math.max(0,finite(env.fogDensity,0)));
    u.set([width,height,0,nodeCount],36);
    p.set([Math.max(.15,Math.min(1.0,finite(env.ambient,.38)))*1.45,Math.max(.1,finite(env.exposure,1)),0,0],40);
    const lights=frame.lights===undefined?[]:validatePointLights(frame.lights);
    u[44]=Math.min(lights.length,LEGACY_SLOTS);
    for(let i=0;i<lights.length;i++){
      const light=lights[i];
      const packed=[...light.position,light.intensity,...Array.from(light.color,srgb),0];
      if(!packed.every(v=>Number.isFinite(Math.fround(v))))throw RangeError('Point light exceeds GPU float range');
      if(i<LEGACY_SLOTS)p.set(packed,48+i*8);
    }
    // Optional sky uses only existing reserved float components, keeping 448 B,
    // camera, tile, sample, light count and light data offsets unchanged.
    const clouds=cloudUniforms(env,frame.time),a=clouds.a,b=clouds.b;
    p[27]=a[0];p[31]=a[1];p[3]=a[2];p[11]=a[3];p[23]=b[3];p.set(b.slice(0,3),45);
    // Point-light color.w pads 0/1 are unused by trace and all light code.
    // Read only by the post pass; no changes to 448-byte uniform ABI.
    const tone=toneMapUniforms(env);p[55]=tone.shadows;p[63]=tone.highlights;
    // Post-only optional confidence-adaptive detail recovery; third light pad.
    p[71]=Math.min(1,Math.max(0,finite(env.reconstructionDetail,0)));
    // Directional disk tangent, 0 retains old .013; -1 is explicit zero radius.
    if(Number.isFinite(sun.angularRadius))p[79]=sun.angularRadius<=0?-1:Math.tan(Math.min(.6,sun.angularRadius));
    // Bloom belongs to a separate post-only 16-byte buffer. misc.zw are trace tile origins.
    const bloom=bloomUniforms(env),postF32=new Float32Array([bloom.intensity,bloom.threshold,bloom.radius,0]);
    // Vacuum consumes only remaining color.w padding of light slots 4..7.
    const vacuum=vacuumUniforms(env,sun);
    if(vacuum.rgba[3]){p[87]=1;p[95]=vacuum.rgba[0];p[103]=vacuum.rgba[1];p[111]=vacuum.rgba[2];p[35]=0;p[40]=Math.max(0,Math.min(1,finite(env.ambient,.38)))*1.45;p[79]=vacuum.angularRadius>0?Math.tan(vacuum.angularRadius):-1;}
    // Mutually exclusive with vacuum, use same four existing optional pads.
    // Marker -1 is water caustics, +1 is vacuum; preserve the 448-byte ABI.
    const caustics=causticUniforms(env,frame.time);
    if(caustics.params[0]>0){p[87]=-1;p[95]=caustics.params[0];p[103]=caustics.params[1];p[111]=caustics.params[2];}
    // Existing 448B ABI: -2 initial clear-water medium, -3 with caustics.
    // The unique matching R43 material supplies RGB coefficients on-device.
    const cameraWater=clearWaterCamera(frame);
    // Explicit free-inspection optical marker, same existing ABI. Keep
    // authored media encodings exactly unchanged. Air origin is -8/-9,
    // water origin -10/-11, exact split-level -6/-7 + 20-bit normal.
    const freeClear=c.freeInspection===true&&!env.vacuum&&(frame.objects??[]).some(o=>o?.visible!==false&&o?.material?.kind==='water-clear-pool'&&waterOpticalCoefficients(o.material));
    if(cameraWater){
      if(cameraWater.waterline){
        // 20 bits fit exactly at these magnitudes (below 8).
        const quantize=v=>Math.round((Math.min(1,Math.max(-1,v))*.5+.5)*1023);
        const packed=quantize(cameraWater.normal[0])+1024*quantize(cameraWater.normal[2]);
        p[87]=-((freeClear?(caustics.params[0]>0?7:6):(caustics.params[0]>0?5:4))+packed/1048576);
      }else p[87]=freeClear?(caustics.params[0]>0?-11:-10):(caustics.params[0]>0?-3:-2);
    }else if(freeClear)p[87]=caustics.params[0]>0?-9:-8;
    return {f32:p,u32:u,postF32};
  }
// Resolve own Rect intent before public legacy route reads. Preserve the
// public Extended lighting error family when that explicit route conflicts;
// no catch retries a malformed rectangle as an ordinary/shaft frame.
function rectangleIntent(frame,context){
  try{return resolveRectLightRoute(frame,context);}catch(error){
    let conflict=false;try{conflict=extendedLightingRequested(frame);}catch{}
    if(conflict)throw new RangeError('Extended lighting / '+error.message);
    throw error;
  }
}
export function packGpuParams(frame,width,height,nodeCount){
    const rect=rectangleIntent(frame);
    if(rect){assertNoAuthoredRectTag(frame);return appendRectLightParams(packGpuParamsPrefix(frame,width,height,nodeCount),rect);}
    if(finiteDryRequest(frame))throw Error('Finite dry volume requires owned scene preparation; use normal compat-balanced WebGpuRenderer');
    const ext=extendedLightingRoute(frame);
    // Preserve public finite/extended getter-safe admission before the
    // additional synthetic-tag scan of otherwise ordinary authored meshes.
    assertNoAuthoredRectTag(frame);
    const prefix=packGpuParamsPrefix(frame,width,height,nodeCount),extLighting=ext?packExtendedLighting(frame):null;
    return {...prefix,...(atmosphereFrameEnabled(frame)?{atmosphereF32:packAtmosphere(frame)}:{}),...(extLighting?{lightingF32:extLighting}:{})};
  }
/** Diagnostic pack uses actual owned path; not an offline rendering capability. */
export function prepareFiniteDryFrame(frame,width,height,limits){
  const ticket=createFiniteDryTicket(frame,{mode:'R',traversalDetail:'directional-xz-ropes'});
  if(!ticket)throw Error('Explicit finite dry volume required');
  const p=prepareFiniteDryTicket(ticket,width,height,limits,packGpuParamsPrefix);
  return {...consumeFiniteDryPrepared(p),ticket,layout:p};
}

/** Prefer a high-performance adapter, but allow the browser's regular hardware
 * selection if a mobile implementation declines that preference. Never force
 * a software adapter. The returned adapter identity remains reported. */
export async function requestWebGpuAdapter(gpu=globalThis.navigator?.gpu){
  if(!gpu)return null;
  const preferred=await gpu.requestAdapter({powerPreference:'high-performance'});
  return preferred??await gpu.requestAdapter();
}
/** Progressive native-WebGPU renderer. No fallback or implicit emulation. */
export class WebGpuRenderer {
  #dryDomain=false;
  #dryPipelines=new Map();
  #dryReceipt=null;
  #dryPending=null;
  #ordinaryReceipt=null;
  #rectActive=false;
  #vertexActive=false;
  #vertexPending=null;
  #rectPending=null;
  static guidedEntrancePortContract=GUIDED_CONTRACT;
  static async createDryDomain(canvas,options={}){
    dryOwnOptions(options,['onStatus']);
    return WebGpuRenderer.create(canvas,{...options,traversal:'fast'},DRY_DOMAIN_TOKEN);
  }
  static async create(canvas,{onStatus=()=>{},traversal='auto',mobileMode='auto',diagnostics=false,previewOptics=null,guidedEntrancePort=false}={},routeToken=null){
    if(routeToken!==null&&routeToken!==DRY_DOMAIN_TOKEN)throw Error('Unknown WebGPU factory route');
    const dedicated=routeToken===DRY_DOMAIN_TOKEN;
    if(dedicated&&(traversal!=='fast'||mobileMode!=='auto'||diagnostics||previewOptics||guidedEntrancePort))throw Error('Incompatible dry domain route');
    if(guidedEntrancePort===true){if(diagnostics||!['auto','compat'].includes(traversal)||!['auto','balanced'].includes(mobileMode))throw Error('Guided exact route requires compatible balanced non-diagnostic renderer');traversal='compat';mobileMode='balanced';}
    else if(guidedEntrancePort!==false)throw Error('Invalid guided entrance port option');
    if(!['auto','balanced','safe'].includes(mobileMode))throw Error('Invalid mobile scheduling mode');
    if(![null,'split2','straight-water'].includes(previewOptics))throw Error('Invalid physical preview optics');
    if(guidedEntrancePort&&previewOptics==='straight-water')throw Error('Guided optics and the straight-water diagnostic require separate renderers');
    if(previewOptics!==null&&diagnostics)throw Error('Physical inspection and diagnostics require separate renderer');
    if (!globalThis.navigator?.gpu) throw new Error('WebGPU unavailable. Requires a secure context and a browser with WebGPU enabled.');
    // Measure sequential host waits, not GPU timestamps. A fresh device may
    // still benefit from browser/driver caches. This is diagnostic only.
    const started=now(),startup={};
    try{onStatus({state:'requesting-adapter',message:'Solicitando adaptador WebGPU…'});}catch{}
    let phase=now();
    const adapter=await requestWebGpuAdapter(navigator.gpu);
    startup.adapterMs=now()-phase;
    if(!adapter)throw new Error('No WebGPU adapter available on this device.');
    if(dedicated&&chooseGpuTraversal(adapter,globalThis.navigator?.userAgent??'','auto')!=='stack-bvh')throw Error('Dry domain requires detected stock-fast adapter');
    try{onStatus({state:'requesting-device',message:'Solicitando dispositivo WebGPU…'});}catch{}
    phase=now();
    const device=await adapter.requestDevice();
    startup.deviceMs=now()-phase;
    phase=now();
    const context=canvas.getContext('webgpu');
    if(!context){device.destroy();throw new Error('WebGPU canvas unavailable. Use a new canvas without a WebGL context.');}
    const format=navigator.gpu.getPreferredCanvasFormat();
    const renderer=new WebGpuRenderer(canvas,adapter,device,context,format,onStatus,traversal,mobileMode,{diagnostics,previewOptics,guidedEntrancePort},routeToken);
    startup.contextMs=now()-phase;
    try{await renderer.#initialize(startup,started);return renderer;}
    catch(error){renderer.dispose();throw error;}
  }
  constructor(canvas,adapter,device,context,format,onStatus,traversal='auto',mobileMode='auto',{diagnostics=false,previewOptics=null,guidedEntrancePort=false}={},routeToken=null){
    if(routeToken!==null&&routeToken!==DRY_DOMAIN_TOKEN)throw Error('Unknown WebGPU constructor route');
    this.#dryDomain=routeToken===DRY_DOMAIN_TOKEN;
    if(guidedEntrancePort===true){if(diagnostics||!['auto','compat'].includes(traversal)||!['auto','balanced'].includes(mobileMode))throw Error('Guided exact route requires compatible balanced non-diagnostic renderer');traversal='compat';mobileMode='balanced';}
    else if(guidedEntrancePort!==false)throw Error('Invalid guided entrance port option');
    if(![null,'split2','straight-water'].includes(previewOptics)||(diagnostics&&previewOptics!==null)||(guidedEntrancePort&&previewOptics==='straight-water'))throw Error('Incompatible preview renderer options');
    this._guided=guidedEntrancePort===true;this._guidedGeneration=0;
    Object.assign(this,{canvas,adapter,device,context,format,onStatus,samples:0,_outputSamples:0,width:0,height:0,disposed:false});
    this.diagnostics=diagnostics===true;this.previewOptics=previewOptics;
    this.traversal=chooseGpuTraversal(adapter,globalThis.navigator?.userAgent??'',traversal);
    if(!['auto','balanced','safe'].includes(mobileMode))throw Error('Invalid mobile scheduling mode');
    this.mobileMode=this.traversal==='threaded-compat'?(mobileMode==='safe'?'safe':'balanced'):null;
    this._mobileSchedule=this.mobileMode?MOBILE_SCHEDULES[this.mobileMode]:null;
    this.traversalDetail=this.mobileMode==='balanced'?'directional-xz-ropes':this.mobileMode==='safe'?'escape-left-first':'stack-near-first';
    this.info={backend:'WebGPU compute path tracing',...(this.diagnostics?{diagnostics:true,diagnosticAuxLayers:GPU_DIAGNOSTIC_AUX_LAYERS}:{}),traversal:this.traversal,traversalDetail:this.traversalDetail,mobileMode:this.mobileMode,mobileModeRequested:mobileMode,
      tileSize:this._mobileSchedule?.tileSize??null,tileBatch:this._mobileSchedule?.tileBatch??null,postTileBatch:this._mobileSchedule?.postTileBatch??null,adapter:{
      vendor:adapter.info?.vendor??'',architecture:adapter.info?.architecture??'',
      device:adapter.info?.device??'',description:adapter.info?.description??'',
      isFallbackAdapter:adapter.info?.isFallbackAdapter??adapter.isFallbackAdapter??null
    },maxStorageBuffer:device.limits.maxStorageBufferBindingSize,maxTextureDimension2D:device.limits.maxTextureDimension2D,maxDimension:Math.min(4096,device.limits.maxTextureDimension2D)};
    this._queue=Promise.resolve();
    this._buffers=[];
    this._lost=null;
    this._gpuError=null;
    this._reuseKey=null;
    this._finiteGeneration=0;this._finitePending=null;
    this._workerOrdinaryGeneration=0;this._workerOrdinaryPending=null;
    this.device.lost.then(info=>{this._lost=info.message||info.reason;this._reuseKey=null;this.cancelFinitePreparation();this.cancelOrdinaryWorkerPreparation();if(this.#dryDomain||this.info.finiteVolume||this.#rectActive||this.#vertexActive){this.#release();this.samples=0;}if(!this.disposed)this.#status('device-lost',{message:this._lost});});
    this.device.addEventListener?.('uncapturederror',event=>{this._reuseKey=null;this._gpuError=event.error?.message||'Uncaptured WebGPU error';this.cancelOrdinaryWorkerPreparation();this.#status('error',{message:this._gpuError});});
  }
  get outputSamples(){return this._outputSamples;}
  get supportsPreviewCancellation(){return this.traversal==='threaded-compat'&&!this.diagnostics&&!this.#rectActive;}
  get isUsable(){return !this.disposed&&!this._lost&&!this._gpuError;}
  get lost(){return this._lost;}
  /** Immutable internal receipt, independent of status telemetry or public info.
   * Neither stale generations nor an errored/disposed device can certify R. */
  getDryDomainReceipt(){
    const r=this.#dryReceipt;return this.#dryDomain&&this.isUsable&&r?.generation===this._finiteGeneration?r:null;
  }
  #assertDryReceipt(receipt){
    if(this.#dryDomain){this.#check();if(!receipt||this.getDryDomainReceipt()!==receipt)throw Error('Dry domain frame superseded');}
  }
  getOrdinaryWorkerReceipt(){
    const r=this.#ordinaryReceipt;
    return this.isUsable&&r?.generation===this._workerOrdinaryGeneration?r:null;
  }
  #status(state,extra={}){try{
    // Do not hand a reentrant status callback mutable route/receipt fields
    // while a finite or Worker snapshot is preparing or active.
    const info=this.#dryDomain||this._finitePending!==null||this.info.finiteVolume||this._workerOrdinaryPending!==null||this.#ordinaryReceipt||this.#rectActive||this.#rectPending!==null||this.#vertexActive||this.#vertexPending!==null?JSON.parse(JSON.stringify(this.info)):this.info;
    this.onStatus({state,samples:this.samples,width:this.width,height:this.height,info,...extra});
  }catch{}}
  cancelFinitePreparation(){this._finiteGeneration++;this._finitePending=null;if(this.#dryDomain)this.#dryReceipt=null;}
  cancelOrdinaryWorkerPreparation(){
    this._workerOrdinaryGeneration++;this.#ordinaryReceipt=null;delete this.info.workerOrdinaryPreparation;
    const pending=this._workerOrdinaryPending;this._workerOrdinaryPending=null;pending?.controller.abort();
  }
  #checkFinitePreparation(generation){this.#check();if(generation!==this._finiteGeneration)throw Error('Finite dry volume preparation superseded or cancelled');}
  #check(){if(this.disposed)throw new Error('WebGPU renderer disposed');if(this._lost)throw new Error('WebGPU device lost: '+this._lost);if(this._gpuError)throw new Error('WebGPU device error: '+this._gpuError);}
  #enqueue(task){
    const promise=this._queue.then(()=>{this.#check();return task();});
    this._queue=promise.catch(()=>{this._reuseKey=null;});
    return promise;
  }
  async #initialize(startup,started){
    if(this.#dryDomain){
      this.#check();
      if(this.traversalDetail!=='stack-near-first'||this.diagnostics||this.previewOptics||this._guided)throw Error('Dry domain requires stock-fast traversal');
      this.info.dryDomainProfile=DRY_DOMAIN_PROFILE;
      this.info.startupTimings=Object.freeze({...startup,shaderSourceMs:null,shaderModuleMs:null,traceInfoMs:null,presentInfoMs:null,tracePipelineMs:null,presentPipelineMs:null,totalMs:now()-started});
      this.#status('awaiting-dry-frame',{message:'Motor WebGPU listo para preparar un dominio admitido.'});return;
    }
    this.#status('compiling',{message:'Compilando los shaders WebGPU. En móviles esta etapa puede tardar.'});
    let phase=now();
    let trace=this.traversalDetail==='directional-xz-ropes'?traceDirectionalCompatibilityWGSL:this.traversal==='threaded-compat'?traceCompatibilityWGSL:traceWGSL;
    if(this.diagnostics){
      const {diagnosticTraceWGSL,diagnosticCompatibilityWGSL,diagnosticDirectionalWGSL}=await import('./webgpu-diagnostics.js');
      trace=this.traversalDetail==='directional-xz-ropes'?diagnosticDirectionalWGSL:this.traversal==='threaded-compat'?diagnosticCompatibilityWGSL:diagnosticTraceWGSL;
      if(typeof trace!=='string'||!trace.length)throw Error('WebGPU diagnostic shader unavailable');
    }
    if(this.previewOptics==='split2'){const {physicalInspectionPreviewWGSL}=await import('./preview-physical-split.js');trace=physicalInspectionPreviewWGSL(trace,{splitLimit:2,namedSlots:this.traversal==='threaded-compat'});}
    if(this.previewOptics==='straight-water'){const {straightWaterInspectionWGSL}=await import('./preview-water-transmission.js');trace=straightWaterInspectionWGSL(trace);this.info.cameraTransmissionDiagnostic=true;}
    if(this._guided){trace=guidedTraceWGSL(trace);this._guidedPipes=await makeGuidedPipelines(this.device);}
    startup.shaderSourceMs=now()-phase;
    phase=now();
    const mod=this.device.createShaderModule({label:this.diagnostics?'CineForge diagnostic trace WGSL':'CineForge path trace WGSL',code:trace});
    const post=this.device.createShaderModule({label:'CineForge spatial filter and tone mapping WGSL',code:presentWGSL});
    startup.shaderModuleMs=now()-phase;
    for(const [shader,key] of [[mod,'traceInfoMs'],[post,'presentInfoMs']]){
      if(!shader.getCompilationInfo){startup[key]=null;continue;}
      phase=now();
      const result=await shader.getCompilationInfo();
      startup[key]=now()-phase;
      const errors=result.messages.filter(m=>m.type==='error');
      if(errors.length)throw new ShaderCompilationError(errors.map(e=>`${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),this.traversalDetail);
    }
    phase=now();
    this.tracePipeline=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
    startup.tracePipelineMs=now()-phase;
    this._legacyTracePipeline=this.tracePipeline;
    this._baseClearcoatTrace=(!this.diagnostics&&!this.previewOptics&&!this._guided)?trace:null;
    phase=now();
    this.presentPipeline=await this.device.createRenderPipelineAsync({
      layout:'auto',vertex:{module:post,entryPoint:'vertex'},fragment:{module:post,entryPoint:'fragment',targets:[{format:this.format}]},
      primitive:{topology:'triangle-list'}
    });
    startup.presentPipelineMs=now()-phase;
    this.#check();
    if(this._guided){this.guidedEntrancePortCapability=CAPABILITY;this.info.guidedEntrancePort=CAPABILITY;}
    startup.totalMs=now()-started;
    this.info.startupTimings=Object.freeze({...startup});
    this.#status('ready',{message:'Motor WebGPU inicializado.'});
  }
  async #dryPipeline(captured,ensure){
    if(!this.#dryDomain||!captured||!ensure||this._legacyTracePipeline||this._baseClearcoatTrace)throw Error('Dry domain pipeline scope mismatch');
    ensure();const {scene,params,spec}=captured,verified=specializeShelterDry(scene,params);
    if(verified.identity!==spec.identity||verified.source!==spec.source||verified.domain.join('.')!==spec.domain.join('.'))throw Error('Dry domain changed during preparation');
    const key=spec.identity+'\n'+spec.source,cached=this.#dryPipelines.get(key);
    if(cached&&this.presentPipeline){this.info.dryDomainCompileMs=0;this.info.dryDomainPipelineReused=true;return cached;}
    const start=now();this.#pushGpuScopes();let result,error,post=this.presentPipeline;
    try{
      this.#status('compiling-dry-domain',{message:'Compilando únicamente el dominio físico solicitado…'});ensure();
      const mod=this.device.createShaderModule({label:'CineForge dry material domain '+spec.route,code:spec.source});
      if(mod.getCompilationInfo){const failures=(await mod.getCompilationInfo()).messages.filter(m=>m.type==='error');ensure();if(failures.length)throw new ShaderCompilationError(failures.map(m=>m.lineNum+':'+m.linePos+' '+m.message).join('\n'),DRY_DOMAIN_PROFILE);}
      result=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});ensure();
      if(!post){
        const pm=this.device.createShaderModule({label:'CineForge spatial filter and tone mapping WGSL',code:presentWGSL});
        if(pm.getCompilationInfo){const failures=(await pm.getCompilationInfo()).messages.filter(m=>m.type==='error');ensure();if(failures.length)throw new ShaderCompilationError(failures.map(m=>m.message).join('\n'),DRY_DOMAIN_PROFILE);}
        post=await this.device.createRenderPipelineAsync({layout:'auto',vertex:{module:pm,entryPoint:'vertex'},fragment:{module:pm,entryPoint:'fragment',targets:[{format:this.format}]},primitive:{topology:'triangle-list'}});ensure();
      }
    }catch(e){error=e;}
    const gpuError=await this.#popGpuScopes();if(error||gpuError)throw error??Error('Dry domain pipeline: '+gpuError.message);
    ensure();this.presentPipeline=post;this.#dryPipelines.set(key,result);this.info.dryDomainCompileMs=now()-start;this.info.dryDomainPipelineReused=false;
    return result;
  }
  async #shelterPipeline(){
    if(!this._baseClearcoatTrace)throw Error('Shelter materials require ordinary full-frame WebGPU R');
    if(!this._shelterPipeline){
      const code=shelterTrace(this._baseClearcoatTrace);
      const mod=this.device.createShaderModule({label:'CineForge shelter materials (ABI8)',code});
      if(mod.getCompilationInfo){
        const errors=(await mod.getCompilationInfo()).messages.filter(m=>m.type==='error');
        if(errors.length)throw new ShaderCompilationError(errors.map(e=>e.lineNum+' '+e.message).join('\n'),this.traversalDetail);
      }
      this._shelterPipeline=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
    }
    return this._shelterPipeline;
  }
  async #materialPipeline(scene){
    const active=scene.materialFloatStride===12;
    if(!active){
      if(this._legacyTracePipeline)this.tracePipeline=this._legacyTracePipeline;
      return;
    }
    if(this.diagnostics||this.previewOptics||this._guided||!this._baseClearcoatTrace)
      throw Error('Experimental material studies require ordinary full-frame R; diagnostic/physical-preview/guided routes are not supported');
    if(scene.materialModel===ENERGY_SUBSTRATE_MODEL){
      if(!this._energySubstratePipeline){
        const code=energySubstrateTraceWGSL(this._baseClearcoatTrace,scene);
        const mod=this.device.createShaderModule({label:'CineForge experimental paired-Fresnel substrate (ABI12)',code});
        if(mod.getCompilationInfo){
          const errors=(await mod.getCompilationInfo()).messages.filter(m=>m.type==='error');
          if(errors.length)throw new ShaderCompilationError(errors.map(e=>`${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),this.traversalDetail);
        }
        this._energySubstratePipeline=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
      }
      this.tracePipeline=this._energySubstratePipeline;
      return;
    }
    if(scene.materialModel!==undefined)throw Error('Unknown experimental material ABI variant');
    if(!this._clearcoatPipeline){
      const code=clearcoatTraceWGSL(this._baseClearcoatTrace,scene);
      const mod=this.device.createShaderModule({label:'CineForge experimental clearcoat (ABI12)',code});
      if(mod.getCompilationInfo){
        const errors=(await mod.getCompilationInfo()).messages.filter(m=>m.type==='error');
        if(errors.length)throw new ShaderCompilationError(errors.map(e=>`${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),this.traversalDetail);
      }
      this._clearcoatPipeline=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
    }
    this.tracePipeline=this._clearcoatPipeline;
  }
  // Compile the archived optical factory only on a validated ordinary R
  // rectangle request. A cached pipeline is not a cached scene/parameter pair.
  async #rectanglePipeline(){
    if(this.diagnostics||this.previewOptics||this._guided||!this._baseClearcoatTrace)throw Error('RectLight requires ordinary full-frame R');
    if(this._rectTracePipeline)return this._rectTracePipeline;
    this.#pushGpuScopes();let result,error;
    try{
      const code=makeRectTraceWGSL(this._baseClearcoatTrace,true);
      const mod=this.device.createShaderModule({label:'CineForge experimental RectLight MIS (512B)',code});
      if(mod.getCompilationInfo){
        const errors=(await mod.getCompilationInfo()).messages.filter(m=>m.type==='error');
        if(errors.length)throw new ShaderCompilationError(errors.map(e=>`${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),'rect-'+this.traversalDetail);
      }
      result=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
    }catch(e){error=e;}
    const gpuError=await this.#popGpuScopes();
    if(error||gpuError)throw error??new Error('RectLight compilation: '+gpuError.message);
    this.#check();this._rectTracePipeline=result;return result;
  }
  // This frozen active shader has native evidence only for stock-fast R.
  // Encoded-zero stays on the untouched legacy pipeline, without a new
  // shader, ABI marker, or compiler wait. Never select by public telemetry.
  async #vertexColorPipeline(scene){
    if(this.traversalDetail!=='stack-near-first'||this.diagnostics||this.previewOptics||this._guided||!this._legacyTracePipeline||this._baseClearcoatTrace!==traceWGSL)throw Error('Vertex RGB multiplier requires direct ordinary stock-fast R');
    if(!scene.vertexColorMultiplier)return this._legacyTracePipeline;
    if(this._vertexColorTracePipeline)return this._vertexColorTracePipeline;
    this.#pushGpuScopes();let result,error;
    try{
      const code=makeVertexColorMultiplierTraceWGSL(scene);
      const mod=this.device.createShaderModule({label:'CineForge experimental vertex RGB multiplier (stock-fast ABI8)',code});
      if(mod.getCompilationInfo){const errors=(await mod.getCompilationInfo()).messages.filter(m=>m.type==='error');if(errors.length)throw new ShaderCompilationError(errors.map(e=>`${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),'vertex-color-stock-fast');}
      result=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
    }catch(e){error=e;}
    const gpuError=await this.#popGpuScopes();
    if(error||gpuError)throw error??new Error('Vertex RGB multiplier compilation: '+gpuError.message);
    this.#check();this._vertexColorTracePipeline=result;return result;
  }
  async #atmospherePipeline(active){
    if(!active)return;
    if(this.diagnostics||this.previewOptics||this._guided||!this._baseClearcoatTrace)throw Error('Atmosphere requires ordinary R; no experimental diagnostics/inspection/AOV/material coactivation');
    if(!this._physicalAtmospherePipeline){
      const code=atmosphereTraceWGSL(this._baseClearcoatTrace);
      const mod=this.device.createShaderModule({label:'CineForge experimental spherical atmosphere WGSL',code});
      if(mod.getCompilationInfo){
        const errors=(await mod.getCompilationInfo()).messages.filter(m=>m.type==='error');
        if(errors.length)throw new ShaderCompilationError(errors.map(e=>`${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),this.traversalDetail);
      }
      this._physicalAtmospherePipeline=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
    }
    this.tracePipeline=this._physicalAtmospherePipeline;
  }
  async #lightingPipeline(){
    if(this.diagnostics||this.previewOptics||this._guided||!this._baseClearcoatTrace)throw Error('Extended lighting/volumetrics require ordinary full-frame R');
    if(!this._extendedLightingPipeline){
      const code=extendedLightingTraceWGSL(this._baseClearcoatTrace);
      const mod=this.device.createShaderModule({label:'CineForge extended lighting and volumetric WGSL',code});
      if(mod.getCompilationInfo){
        const errors=(await mod.getCompilationInfo()).messages.filter(m=>m.type==='error');
        if(errors.length)throw new ShaderCompilationError(errors.map(e=>`${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),this.traversalDetail);
      }
      this._extendedLightingPipeline=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
    }
    return this._extendedLightingPipeline;
  }
  // Compile only the explicit nonzero R route. A failed lazy compile cannot
  // replace the previously retained image or leave a partial pipeline cache.
  async #denseBloomPipelines(){
    if(this._denseBloomPipes)return this._denseBloomPipes;
    this.#pushGpuScopes();let result,error;
    try{
      const modules=['horizontal','vertical'].map(axis=>this.device.createShaderModule({label:'CineForge dense Gaussian bloom '+axis,code:denseBloomComputeWGSL(axis)}));
      const post=this.device.createShaderModule({label:'CineForge dense Gaussian bloom present',code:denseBloomPresentWGSL(presentWGSL)});
      for(const module of [...modules,post])if(module.getCompilationInfo){
        const errors=(await module.getCompilationInfo()).messages.filter(m=>m.type==='error');
        if(errors.length)throw new ShaderCompilationError(errors.map(e=>`${e.lineNum}:${e.linePos} ${e.message}`).join('\n'),'gaussian-bloom');
      }
      const horizontal=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:modules[0],entryPoint:'main'}});
      const vertical=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:modules[1],entryPoint:'main'}});
      const present=await this.device.createRenderPipelineAsync({layout:'auto',vertex:{module:post,entryPoint:'vertex'},fragment:{module:post,entryPoint:'fragment',targets:[{format:this.format}]},primitive:{topology:'triangle-list'}});
      result={horizontal,vertical,present};
    }catch(e){error=e;}
    const gpuError=await this.#popGpuScopes();
    if(error||gpuError)throw error??new Error('Gaussian bloom compilation: '+gpuError.message);
    this.#check();this._denseBloomPipes=result;return result;
  }
  #encodeDenseBloom(enc,axis){
    const b=this._denseBloom;if(!b)return;
    const pass=enc.beginComputePass();pass.setPipeline(b.pipes[axis]);pass.setBindGroup(0,b[axis]);
    pass.dispatchWorkgroups(...denseBloomDispatch(this.width,this.height,axis));pass.end();
  }
  #encodeDenseBloomPair(enc){
    if(!this._denseBloom)return;
    this.device.queue.writeBuffer(this._denseBloom.uniform,0,this._denseBloom.params.f32);
    this.#encodeDenseBloom(enc,'horizontal');this.#encodeDenseBloom(enc,'vertical');
    this.info.lastDenseBloomPasses=2;this.info.lastDenseBloomWaits=0;
  }
  #activePresentPipeline(){return this._denseBloom?.pipes.present??this.presentPipeline;}
  #denseBloomInfo(params){
    this.info.gaussianBloom={kernel:'gaussian',boundary:'zero-extension',support:params.support,sigma:params.sigma,extraBytes:params.extraBytes};
    this.info.lastDenseBloomPasses=0;this.info.lastDenseBloomWaits=0;
  }
  #buffer(label,data,size=null,extraUsage=0){
    const flags=usage();
    const n=byteSize(size??data.byteLength);
    if(n>this.device.limits.maxStorageBufferBindingSize||n>this.device.limits.maxBufferSize)throw new Error(`${label}: ${n} bytes exceed GPU buffer limit`);
    const b=this.device.createBuffer({label,size:n,usage:flags.STORAGE|flags.COPY_DST|extraUsage});
    this._buffers.push(b);
    if(data?.byteLength)this.device.queue.writeBuffer(b,0,data);
    return b;
  }
  // Validation-only scopes miss mobile allocation/driver failures. Capture
  // all three WebGPU error classes and balance every scope, even on throws.
  #pushGpuScopes(){for(const filter of ['internal','out-of-memory','validation'])this.device.pushErrorScope(filter);}
  async #popGpuScopes(){
    let error=null;
    for(let i=0;i<3;i++){try{error=(await this.device.popErrorScope())??error;}catch(e){error??=e;}}
    return error;
  }
  #release(){
    this._reuseKey=null;this.#ordinaryReceipt=null;this.#dryReceipt=null;
    this._guidedField?.destroy();this._guidedField=null;
    for(const b of this._buffers)b.destroy();
    this._buffers=[];
    this._sceneBuffers=null;this._guideBuffer=null;this._diagnosticAuxBuffer=null;this._expectedProbe=null;this._probeResult=null;this._probeFrame=null;
    this.traceGroup=null;this.presentGroup=null;
    if(this.info.extendedLighting||this.lightingUniform){
      this.info.frameStorageBytes=0;this.info.pointLightCount=0;
      delete this.info.extendedLighting;delete this.info.lightingUniformBytes;delete this.info.extendedLightingLocalShadows;delete this.info.experimentalShaftApproximation;
    }
    if(this._denseBloom||this.info.gaussianBloom){
      // All frame storage has been released, including both HDR buffers.
      // Do not report the old Gaussian route after a failed frame upload.
      this.info.frameStorageBytes=0;this.info.pointLightCount=0;
      delete this.info.gaussianBloom;delete this.info.lastDenseBloomPasses;delete this.info.lastDenseBloomWaits;
    }
    this._denseBloom=null;delete this.info.combinedLightBloom;
    this._output?.destroy();
    this._output=null;this._outputSamples=0;
    this.uniform?.destroy();this.postUniform?.destroy();this.postUniform=null;this.atmosphereUniform?.destroy();this.atmosphereUniform=null;this.lightingUniform?.destroy();this.lightingUniform=null;
    this.uniform=null;
    delete this.info.finiteVolume;delete this.info.workerOrdinaryPreparation;
    if(this.#rectActive){this.info.frameStorageBytes=0;this.info.pointLightCount=0;}
    this.#rectActive=false;delete this.info.experimentalRectLight;delete this.info.rectUniformBytes;
    this.#vertexActive=false;delete this.info.experimentalVertexColor;delete this.info.vertexColorRoute;
  }
  async #finiteVolumePipeline(){
    if(this._finiteVolumePipeline)return this._finiteVolumePipeline;
    if(this.traversalDetail!=='directional-xz-ropes'||this.diagnostics||this.previewOptics||this._guided)throw Error('Finite dry volume requires compat-balanced directional R');
    this.#pushGpuScopes();let result,error;
    try{
      const mod=this.device.createShaderModule({label:'CineForge finite dry solar+local volume (512B + 816B)',code:finiteVolumeTraceWGSL()});
      if(mod.getCompilationInfo){const failures=(await mod.getCompilationInfo()).messages.filter(m=>m.type==='error');if(failures.length)throw new ShaderCompilationError(failures.map(m=>m.message).join('\n'),'finite-volume-directional');}
      result=await this.device.createComputePipelineAsync({layout:'auto',compute:{module:mod,entryPoint:'main'}});
    }catch(e){error=e;}
    const gpuError=await this.#popGpuScopes();
    if(error||gpuError)throw error??new Error('Finite volume compilation: '+gpuError.message);
    this.#check();this._finiteVolumePipeline=result;return result;
  }
  async #setFiniteDryFrame(ticket,width,height,generation){
    const ensure=()=>this.#checkFinitePreparation(generation),start=now();
    const stage={all:[],buffers:[],output:null,configured:false};
    const oldCanvas={width:this.canvas.width,height:this.canvas.height};
    const destroyStage=()=>{for(const r of stage.all)try{r.destroy();}catch{};stage.all=[];};
    const restoreCanvas=()=>{
      if(!stage.configured||!this.isUsable)return;
      try{
        this.canvas.width=oldCanvas.width;this.canvas.height=oldCanvas.height;
        this.context.configure({device:this.device,format:this.format,alphaMode:'opaque',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
        if(this._output&&this._outputSamples>0&&this.width===oldCanvas.width&&this.height===oldCanvas.height){
          const enc=this.device.createCommandEncoder();
          enc.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);this.device.queue.submit([enc.finish()]);
        }
      }catch{this._outputSamples=0;}
    };
    try{
      ensure();
      this.#status('building',{message:'Preparando volumen finito, luces y geometría opaca…'});
      ensure();
      const p=prepareFiniteDryTicket(ticket,width,height,this.device.limits,packGpuParamsPrefix);
      const {scene,params,ropes,probes,dense}=consumeFiniteDryPrepared(p);
      ensure();
      const tracePipeline=await this.#finiteVolumePipeline();ensure();
      const densePipes=dense?await this.#denseBloomPipelines():null;ensure();
      const flags=usage(),compact=p.compactBytes;
      const buffer=(label,size,usage,data=null,retained=true)=>{
        const b=this.device.createBuffer({label,size,usage});stage.all.push(b);if(retained)stage.buffers.push(b);
        if(data?.byteLength)this.device.queue.writeBuffer(b,0,data);return b;
      };
      const storage=(label,data,size=null,extra=0)=>buffer(label,byteSize(size??data.byteLength),flags.STORAGE|flags.COPY_DST|extra,data);
      const uniform=(label,data,retained=false)=>buffer(label,data.byteLength,flags.UNIFORM|flags.COPY_DST,data,retained);
      const group=(pipeline,items)=>this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:items.map((buffer,binding)=>({binding,resource:{buffer}}))});
      // Stage all resources without touching the old frame. A failure at any
      // allocation/binding/scope pop destroys only this bundle.
      this.#pushGpuScopes();let allocationError;
      try{
        stage.uniform=uniform('frame parameters',params.f32);
        stage.postUniform=uniform('optical bloom post parameters',params.postF32);
        const tri=storage('triangles',scene.triangles),nodes=storage('BVH',scene.nodes),materials=storage('materials',scene.materials);
        stage.sceneBuffers={triangles:tri,nodes,materials};
        const acc=storage('accumulation',null,width*height*16),guide=storage('normal/depth guides',null,width*height*16+compact,flags.COPY_SRC??0);
        const aux=storage('linear albedo and luminance squared moment',null,width*height*16);
        stage.guide=guide;
        const escape=storage('threaded BVH directional ropes',ropes);
        stage.lightingUniform=uniform('extended punctual lighting parameters',params.lightingF32);
        stage.traceGroup=group(tracePipeline,[stage.uniform,tri,nodes,materials,acc,guide,aux,escape,stage.lightingUniform]);
        stage.output=this.device.createTexture({label:'persistent rendered frame',size:[width,height],format:this.format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});stage.all.push(stage.output);
        const presentItems=[stage.uniform,acc,guide,aux,stage.postUniform];
        if(dense){
          const u=uniform('Gaussian bloom coefficients',dense.f32,true),h=storage('Gaussian bloom horizontal HDR',null,dense.bufferBytes),v=storage('Gaussian bloom vertical HDR',null,dense.bufferBytes);
          stage.denseBloom={uniform:u,params:dense,pipes:densePipes,horizontal:group(densePipes.horizontal,[u,acc,h]),vertical:group(densePipes.vertical,[u,h,v])};
          presentItems.push(v);
        }
        stage.presentGroup=group(densePipes?.present??this.presentPipeline,presentItems);
      }catch(e){allocationError=e;}
      const allocationGpuError=await this.#popGpuScopes();
      if(allocationError||allocationGpuError)throw allocationError??new Error('Finite volume GPU allocation: '+allocationGpuError.message);
      ensure();
      // Canvas configuration is the only external surface mutation. Keep the
      // old texture and resources until successful, validated configuration.
      this.#pushGpuScopes();let configError;stage.configured=true;
      try{
        this.canvas.width=width;this.canvas.height=height;
        this.context.configure({device:this.device,format:this.format,alphaMode:'opaque',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
      }catch(e){configError=e;}
      const configGpuError=await this.#popGpuScopes();
      if(configError||configGpuError)throw configError??new Error('Finite volume canvas configuration: '+configGpuError.message);
      ensure();
      // Atomic ownership swap, no user callback between releasing old bundle
      // and installing the fully staged one.
      this.#release();
      this._animationPlan=null;this.samples=0;this._outputSamples=0;this.width=width;this.height=height;
      this.tracePipeline=tracePipeline;this.uniform=stage.uniform;this.postUniform=stage.postUniform;
      this.lightingUniform=stage.lightingUniform;this._buffers=stage.buffers;
      this._sceneBuffers=stage.sceneBuffers;this._guideBuffer=stage.guide;this._diagnosticAuxBuffer=null;
      this._output=stage.output;this.traceGroup=stage.traceGroup;this.presentGroup=stage.presentGroup;
      this._denseBloom=stage.denseBloom??null;this._params=params;this._expectedProbe=probes;this._probeFrame=null;this._probeResult=null;
      stage.all=[];stage.configured=false;
      const sceneBytes=scene.triangles.byteLength+scene.nodes.byteLength+scene.materials.byteLength+ropes.byteLength;
      this.info={...this.info,sceneBytes,frameStorageBytes:width*height*52+compact+p.extraFrameStorageBytes,tileSize:this._mobileSchedule.tileSize,tileBatch:this._mobileSchedule.tileBatch,postTileBatch:this._mobileSchedule.postTileBatch,compactProbe:true,
        pointLightCount:ticket.localLights,triangleCount:scene.triangleCount,nodeCount:scene.nodeCount,materialCount:scene.materialCount,buildMs:scene.buildMs,uploadAndBuildMs:now()-start,totalSampleMs:0,lastSampleMs:0,totalTraceMs:0,lastTraceMs:0,totalFilterMs:0,lastFilterMs:0,animationOptimized:false,animationWriteBytes:0,geometryReused:false,geometryVerification:null,
        extendedLighting:true,lightingUniformBytes:816,extendedLightingLocalShadows:true,
        finiteVolume:{profile:ticket.profile,source:'single-scatter-solar-local',scope:'bounded dry opaque directional R',traceUniformBytes:512,lightingUniformBytes:816,steps:params.f32[125],gaussian:!!dense}};
      delete this.info.experimentalShaftApproximation;delete this.info.experimentalPhysicalAtmosphere;delete this.info.atmosphereUniformBytes;delete this.info.experimentalSubstrateEnergy;delete this.info.experimentalClearcoat;delete this.info.materialFloatStride;
      if(dense){this.#denseBloomInfo(dense);this.info.combinedLightBloom={pointLights:ticket.localLights,extraBytes:816+dense.extraBytes,traceUniformBytes:512,lightingUniformBytes:816,postCoefficientBytes:272};}
      this.#status('frame-ready');return this;
    }catch(error){restoreCanvas();destroyStage();throw error;}
    finally{if(this._finitePending===generation)this._finitePending=null;}
  }
  #exclusiveFrameRoute(frame){
    denyVertexColorOffline(frame,'ordinary/public lighting route');
    // Never let a status callback, awaited public builder or compilation
    // silently promote an ordinary/public-lights frame to the Rect route.
    if(this.#rectRoute(frame))throw Error('RectLight requires original owned R preparation');
    const ext=extendedLightingRoute(frame,{diagnostics:this.diagnostics,previewOptics:this.previewOptics,guided:this._guided});
    const gaussian=denseBloomRequested(frame.environment);
    if(gaussian&&(this.diagnostics||this.previewOptics||this._guided||frame.camera?.guidedEntrancePort||frame.camera?.guidedEntrancePortCertificate||atmosphereFrameEnabled(frame)||energySubstrateFrameEnabled(frame)||clearcoatFrameEnabled(frame)))throw Error('Gaussian bloom requires ordinary full-frame R; experimental trace/diagnostic/inspection routes are outside scope');
    return {ext,gaussian,mode:ext&&gaussian?'Extended lighting + Gaussian bloom':gaussian?'Gaussian bloom':ext?'Extended lighting':null};
  }
  #verifyExclusiveFrame(frame,snapshot,width,height,preparedScene=null){
    this.#check();
    let route;
    try{route=this.#exclusiveFrameRoute(frame);}catch(error){throw Error(`${snapshot.mode??'Ordinary frame'} route changed during preparation: ${error.message}`);}
    if(route.mode!==snapshot.mode)throw Error(`${snapshot.mode??'Ordinary frame'} route changed during preparation`);
    if(!snapshot.mode)return;
    // These two opt-ins admit only the ordinary ABI8 physical geometry.
    // Repack synchronously at the final validation boundary, including after
    // an awaited builder, so mutation during that await cannot look valid.
    const freshScene=buildGpuScene(frame);
    if(route.ext)assertExtendedPackedScene(freshScene);
    const fresh=packGpuParams(frame,width,height,freshScene.nodeCount);
    if(freshScene.materialFloatStride===12||fresh.atmosphereF32||(!route.ext&&fresh.lightingF32)||(route.ext&&fresh.lightingF32?.byteLength!==816))throw Error(`${snapshot.mode} frame route changed during preparation`);
    const freshDense=route.gaussian?packDenseBloom(route.gaussian,width,height,fresh.f32[41],this.device.limits):null;
    if((preparedScene&&!packedSceneExact(snapshot.scene,preparedScene))||!packedSceneExact(snapshot.scene,freshScene)||!packedExact(snapshot.params.f32,fresh.f32)||!packedExact(snapshot.params.postF32,fresh.postF32)||(route.ext&&!packedExact(snapshot.params.lightingF32,fresh.lightingF32))||(route.gaussian&&!packedExact(snapshot.denseParams?.f32,freshDense?.f32)))throw Error(`${snapshot.mode} frame/packed geometry or controls changed during preparation`);
  }
  async #prepareAndUpload(frame,width,height,start,notify=true,preparedScene=null,legacyBuilder=false,onBuilding=null,expectedMode=undefined){
    const route=this.#exclusiveFrameRoute(frame);
    assertShelterLiveFrame(frame,{diagnostics:this.diagnostics,previewOptics:this.previewOptics,guided:this._guided});
    if(expectedMode!==undefined&&route.mode!==expectedMode)throw Error(`${expectedMode??'Ordinary frame'} route changed during preparation`);
    const snapshot={mode:route.mode};
    // Preserve the ordinary progress notification before building. Its
    // callback may synchronously change authored data, but cannot select a
    // new experimental route without a new setFrame call.
    if(!route.mode&&onBuilding){onBuilding();this.#verifyExclusiveFrame(frame,snapshot,width,height);}
    const pending=preparedScene??(legacyBuilder?buildGpuScene(frame):buildEnergySubstrateScene(frame));
    if(route.mode){
      const scene=typeof pending?.then==='function'?buildGpuScene(frame):pending;
      const params=packGpuParams(frame,width,height,scene.nodeCount);
      snapshot.scene=scene;snapshot.params=params;
      snapshot.denseParams=route.gaussian?packDenseBloom(route.gaussian,width,height,params.f32[41],this.device.limits):null;
      // For active routes capture the complete packed contract before any
      // external status callback as well as before the awaited builder.
      if(onBuilding)onBuilding();
    }
    // Keep the public scene builder awaited. Capture the route first even on
    // legacy entry, to reject a silent late promotion to either opt-in.
    const scene=preparedScene===null||typeof pending?.then==='function'?await pending:pending;
    this.#verifyExclusiveFrame(frame,snapshot,width,height,scene);
    return this.#uploadScene(frame,scene,width,height,start,notify);
  }
  #rectRoute(frame){return rectangleIntent(frame,{diagnostics:this.diagnostics,previewOptics:this.previewOptics,guided:this._guided});}
  #prepareRectangleFrame(frame,width,height,generation=this._finiteGeneration){
    if(!this.#rectRoute(frame))throw Error('RectLight original active frame required');
    this.#check();width=Math.floor(width);height=Math.floor(height);
    if(!(width>0&&height>0&&width<=this.info.maxDimension&&height<=this.info.maxDimension))throw Error('Invalid RectLight WebGPU dimensions');
    const workLimit=this.device.limits.maxComputeWorkgroupsPerDimension*8;
    if(width>workLimit||height>workLimit)throw Error('RectLight exceeds adapter dispatch limits');
    const scene=buildEnergySubstrateScene(frame),params=packGpuParams(frame,width,height,scene.nodeCount);
    return {scene,params,generation,width,height};
  }
  // Separate active-only transaction: the prior image, sample count and GPU
  // resource bundle remain usable after validation/compile/staged-upload
  // failures. No changes to the ordinary OFF allocation path.
  async #uploadRectangleScene(frame,scene,prepared,width,height,start,notify){
    if(!prepared||scene!==prepared.scene||prepared.width!==width||prepared.height!==height)throw Error('RectLight requires its original exact prepared frame');
    const {params,generation}=prepared;
    const ensure=()=>{
      this.#check();
      if(generation!==this._finiteGeneration)throw Error('RectLight frame preparation superseded or cancelled');
      if(!this.#rectRoute(frame))throw Error('RectLight route changed during preparation');
      assertRectLightPair(frame,scene,params,packGpuParams);
      if(params.u32[36]!==width||params.u32[37]!==height)throw Error('RectLight prepared resolution changed');
    };
    ensure();
    const limit=Math.min(this.device.limits.maxStorageBufferBindingSize,this.device.limits.maxBufferSize);
    const uniformLimit=Math.min(this.device.limits.maxUniformBufferBindingSize??Infinity,this.device.limits.maxBufferSize);
    const escapes=this.traversalDetail==='directional-xz-ropes'?buildBvhDirectionalEscapes(scene.nodes,scene.nodeCount):this.traversal==='threaded-compat'?buildBvhEscapes(scene.nodes,scene.nodeCount):null;
    const compact=escapes?probePixels(width,height).length*16:0;
    if([params.f32.byteLength,params.postF32.byteLength].some(n=>n>uniformLimit)||
       [scene.triangles.byteLength,scene.nodes.byteLength,scene.materials.byteLength,escapes?.byteLength??0,width*height*16+compact].some(n=>byteSize(n)>limit))throw Error('RectLight scene or uniform storage exceeds WebGPU adapter limits');
    const expected=probePackedScene(scene,params,width,height);
    if(!expected.indices.length||expected.hits.length!==expected.indices.length)throw Error('RectLight exact compact/full probe expectation missing');
    const stage={all:[],buffers:[],configured:false};
    const oldCanvas={width:this.canvas.width,height:this.canvas.height};
    const destroyStage=()=>{for(const r of stage.all)try{r.destroy();}catch{};stage.all=[];};
    const restoreCanvas=()=>{
      if(!stage.configured||!this.isUsable)return;
      try{
        this.canvas.width=oldCanvas.width;this.canvas.height=oldCanvas.height;
        this.context.configure({device:this.device,format:this.format,alphaMode:'opaque',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
        if(this._output&&this._outputSamples>0&&this.width===oldCanvas.width&&this.height===oldCanvas.height){
          const enc=this.device.createCommandEncoder();enc.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);this.device.queue.submit([enc.finish()]);
        }
      }catch{this._outputSamples=0;}
    };
    try{
      // Even a cached async pipeline yields: validate the entire original
      // frame, packed geometry and initial uniform again after the await.
      const tracePipeline=await this.#rectanglePipeline();ensure();
      const flags=usage();
      const buffer=(label,size,usage,data=null,retained=true)=>{
        const b=this.device.createBuffer({label,size,usage});stage.all.push(b);if(retained)stage.buffers.push(b);
        if(data?.byteLength)this.device.queue.writeBuffer(b,0,data);return b;
      };
      const storage=(label,data,size=null,extra=0)=>buffer(label,byteSize(size??data.byteLength),flags.STORAGE|flags.COPY_DST|extra,data);
      const uniform=(label,data)=>buffer(label,data.byteLength,flags.UNIFORM|flags.COPY_DST,data,false);
      const group=(pipeline,items)=>this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:items.map((buffer,binding)=>({binding,resource:{buffer}}))});
      this.#pushGpuScopes();let allocationError;
      try{
        stage.uniform=uniform('frame parameters',params.f32);
        stage.postUniform=uniform('optical bloom post parameters',params.postF32);
        const tri=storage('triangles',scene.triangles),nodes=storage('BVH',scene.nodes),materials=storage('materials',scene.materials);
        stage.sceneBuffers={triangles:tri,nodes,materials};
        const acc=storage('accumulation',null,width*height*16),guide=storage('normal/depth guides',null,width*height*16+compact,flags.COPY_SRC??0);
        const aux=storage('linear albedo and luminance squared moment',null,width*height*16);stage.guide=guide;
        const items=[stage.uniform,tri,nodes,materials,acc,guide,aux];
        if(escapes)items.push(storage(this.traversalDetail==='directional-xz-ropes'?'threaded BVH directional ropes':'threaded BVH escapes',escapes));
        stage.traceGroup=group(tracePipeline,items);
        stage.output=this.device.createTexture({label:'persistent rendered frame',size:[width,height],format:this.format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});stage.all.push(stage.output);
        stage.presentGroup=group(this.presentPipeline,[stage.uniform,acc,guide,aux,stage.postUniform]);
      }catch(e){allocationError=e;}
      const allocationGpuError=await this.#popGpuScopes();
      if(allocationError||allocationGpuError)throw allocationError??new Error('RectLight GPU allocation: '+allocationGpuError.message);
      ensure();
      this.#pushGpuScopes();let configError;stage.configured=true;
      try{
        this.canvas.width=width;this.canvas.height=height;
        this.context.configure({device:this.device,format:this.format,alphaMode:'opaque',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
      }catch(e){configError=e;}
      const configGpuError=await this.#popGpuScopes();
      if(configError||configGpuError)throw configError??new Error('RectLight canvas configuration: '+configGpuError.message);
      // No callback, asynchronous gap or speculative release after this check.
      ensure();this.#release();
      this._animationPlan=null;this.samples=0;this._outputSamples=0;this.width=width;this.height=height;
      this.tracePipeline=tracePipeline;this.uniform=stage.uniform;this.postUniform=stage.postUniform;this._buffers=stage.buffers;
      this._sceneBuffers=stage.sceneBuffers;this._guideBuffer=stage.guide;this._diagnosticAuxBuffer=null;this._output=stage.output;
      this.traceGroup=stage.traceGroup;this.presentGroup=stage.presentGroup;this._params=params;this._expectedProbe=expected;this._probeFrame=null;this._probeResult=null;
      stage.all=[];stage.configured=false;this.#rectActive=true;
      const sceneBytes=scene.triangles.byteLength+scene.nodes.byteLength+scene.materials.byteLength+(escapes?.byteLength??0);
      this.info={...this.info,sceneBytes,frameStorageBytes:width*height*52+compact+64,tileSize:this._mobileSchedule?.tileSize??null,tileBatch:this._mobileSchedule?.tileBatch??null,postTileBatch:this._mobileSchedule?.postTileBatch??null,compactProbe:!!escapes,
        pointLightCount:0,triangleCount:scene.triangleCount,nodeCount:scene.nodeCount,materialCount:scene.materialCount,buildMs:scene.buildMs,uploadAndBuildMs:now()-start,totalSampleMs:0,lastSampleMs:0,totalTraceMs:this.mobileMode?0:null,lastTraceMs:this.mobileMode?0:null,totalFilterMs:this.mobileMode?0:null,lastFilterMs:this.mobileMode?0:null,animationOptimized:false,animationWriteBytes:0,geometryReused:false,geometryVerification:null,
        experimentalRectLight:true,rectUniformBytes:512};
      delete this.info.experimentalShaftApproximation;delete this.info.experimentalPhysicalAtmosphere;delete this.info.atmosphereUniformBytes;delete this.info.experimentalSubstrateEnergy;delete this.info.experimentalClearcoat;delete this.info.materialFloatStride;
      if(notify)this.#status('frame-ready');return this;
    }catch(error){restoreCanvas();destroyStage();throw error;}
  }
  async #uploadScene(frame,scene,width,height,start,notify=true,ownedOrdinary=null,ensureOrdinary=null,preparedRect=null,preparedVertex=null,ensureVertex=null,preparedDry=null,ensureDry=null){
      const ensure=ensureOrdinary??ensureVertex??ensureDry;
      ensure?.();
      width=Math.floor(width);height=Math.floor(height);
      const max=this.info.maxDimension;
      if(!(width>0&&height>0&&width<=max&&height<=max))throw new Error(`Invalid WebGPU dimensions: use 1–${max} pixels per axis`);
      const workLimit=this.device.limits.maxComputeWorkgroupsPerDimension*8;
      if(width>workLimit||height>workLimit)throw new Error('Image exceeds adapter dispatch limits');
      this.#check();
      if(ownedOrdinary&&(!ensureOrdinary||frame!==null||scene!==ownedOrdinary.pack.scene||ownedOrdinary.pack.width!==width||ownedOrdinary.pack.height!==height||ownedOrdinary.pack.traversalDetail!==this.traversalDetail||this.traversal!=='threaded-compat'||this.diagnostics||this.previewOptics||this._guided))throw Error('Ordinary Worker packed-frame scope mismatch');
      const prepared=ownedOrdinary?.pack??null;
      if(this.#dryDomain&&(!preparedDry||!ensureDry||ownedOrdinary||preparedRect||preparedVertex||frame!==null||scene!==preparedDry.scene||preparedDry.width!==width||preparedDry.height!==height||this.traversalDetail!=='stack-near-first'||this.diagnostics||this.previewOptics||this._guided))throw Error('Dry domain captured upload scope mismatch');
      if(!this.#dryDomain&&preparedDry)throw Error('Dry domain descriptor outside dedicated factory');
      if(preparedVertex&&(!ensureVertex||ownedOrdinary||preparedRect||frame!==null||scene!==preparedVertex.scene||preparedVertex.width!==width||preparedVertex.height!==height||this.traversalDetail!=='stack-near-first'||this.diagnostics||this.previewOptics||this._guided))throw Error('Vertex RGB multiplier captured frame scope mismatch');
      if(!preparedVertex&&scene.vertexColorMultiplier!==undefined)throw Error('Vertex RGB multiplier packed scene requires explicit captured R intent');
      if(!preparedDry&&!preparedVertex&&!prepared){denyVertexColorOffline(frame,'ordinary upload');assertShelterLiveFrame(frame,{diagnostics:this.diagnostics,previewOptics:this.previewOptics,guided:this._guided});}
      const shelter=assertShelterLiveScene(scene);
      const rect=preparedDry||prepared||preparedVertex?null:this.#rectRoute(frame);
      if(rect){
        if(ownedOrdinary||scene.rectLight!==true)throw Error('RectLight exclusive R packed-scene mismatch');
        return this.#uploadRectangleScene(frame,scene,preparedRect,width,height,start,notify);
      }
      if(preparedRect||scene.rectLight!==undefined||hasRectPackedTag(scene))throw Error('RectLight packed scene without original active R route');
      const auxBytes=width*height*16*(this.diagnostics?GPU_DIAGNOSTIC_AUX_LAYERS:1);
      const sizes=[scene.triangles.byteLength,scene.nodes.byteLength,scene.materials.byteLength,width*height*16,auxBytes];
      const limit=Math.min(this.device.limits.maxStorageBufferBindingSize,this.device.limits.maxBufferSize);
      if(sizes.some(n=>n>limit))throw new Error('Scene or image storage exceeds WebGPU adapter limits; reduce scene complexity or resolution.');
      let assertCertified=null,certifiedCamera=null;
      if(this._guided){assertCertified=(await import('./guided-scene-adapter.js')).assertGuidedEntrancePortFrame;assertCertified(frame);certifiedCamera=frame.camera;}
      else if(frame?.camera?.guidedEntrancePort||frame?.camera?.guidedEntrancePortCertificate)throw Error('Guided frame requires explicit renderer route');
      // Selected Worker already applied the exact authored/post-adjustment guards.
      // The public standalone artistic shafts and combined opt-in paths remain on setFrame.
      const route=preparedDry||prepared||preparedVertex?{ext:null,gaussian:null,mode:null}:this.#exclusiveFrameRoute(frame),ext=route.ext,gaussian=route.gaussian;
      const params=preparedDry?.params??preparedVertex?.params??prepared?.params??packGpuParams(frame,width,height,scene.nodeCount);
      if(gaussian&&(this.diagnostics||this.previewOptics||this._guided||(!ext&&params.lightingF32)||params.atmosphereF32||scene.materialFloatStride===12))throw Error('Gaussian bloom requires ordinary full-frame R; experimental trace/diagnostic/inspection routes are outside scope');
      const denseParams=gaussian?packDenseBloom(gaussian,width,height,params.f32[41],this.device.limits):null;
      if(ext){
        assertExtendedPackedScene(scene);
        if(params.atmosphereF32||params.f32.byteLength!==448||params.lightingF32?.byteLength!==816)throw Error('Extended lighting exclusive ABI mismatch');
      }
      const snapshot={mode:route.mode,scene,params,denseParams};
      const compileDense=!!denseParams&&!this._denseBloomPipes;
      const compileLighting=!!ext&&!this._extendedLightingPipeline;
      const densePipes=denseParams?(this._denseBloomPipes??await this.#denseBloomPipelines()):null;
      const lightingPipeline=ext?(this._extendedLightingPipeline??await this.#lightingPipeline()):null;
      if(compileDense||compileLighting){
        // Both independently bound pipelines may yield. Validate the SAME
        // immutable route and geometry/main/secondary/post/dense pack after
        // all compilation waits before releasing a prior verified frame.
        this.#verifyExclusiveFrame(frame,snapshot,width,height);
        if(gaussian){
          // Preserve the public awaited builder, and verify again after its
          // await (including combined route when only lighting was cold).
          const freshScene=await buildEnergySubstrateScene(frame);
          this.#verifyExclusiveFrame(frame,snapshot,width,height,freshScene);
        }
      }
      if(params.atmosphereF32&&(this.diagnostics||this.previewOptics||this._guided))throw Error('Atmosphere study requires ordinary full-frame R');
      if(params.lightingF32&&params.atmosphereF32)throw Error('Extended lighting/volumetrics cannot coactivate with spherical atmosphere');
      if(params.lightingF32&&(this.diagnostics||this.previewOptics||this._guided))throw Error('Extended lighting/volumetrics require ordinary full-frame R');
      if(this._guided){
        if(!(params.f32[87]<=-6&&params.f32[87]>=-11))throw Error('Guided exact optical marker unavailable');
        this._guidedKey=await assertPackedGuided(frame,scene,params);
        assertCertified(frame);if(frame.camera!==certifiedCamera)throw Error('Guided camera changed during GPU verification');
        if(++this._guidedGeneration>16777215)throw Error('Guided job generation exhausted');
      }
      const escapes=prepared?prepared.escapes:this.traversalDetail==='directional-xz-ropes'?buildBvhDirectionalEscapes(scene.nodes,scene.nodeCount):this.traversal==='threaded-compat'?buildBvhEscapes(scene.nodes,scene.nodeCount):null;
      const compactProbeBytes=escapes?probePixels(width,height).length*16:0;
      if(prepared&&compactProbeBytes!==prepared.compactProbeBytes)throw Error('Ordinary Worker compact probe storage mismatch');
      if(prepared&&(escapes.byteLength>limit||
        [params.f32.byteLength,params.postF32.byteLength].some(n=>n>this.device.limits.maxBufferSize||n>(this.device.limits.maxUniformBufferBindingSize??Infinity))))
        throw Error('Ordinary Worker escape or uniform storage exceeds WebGPU adapter limits');
      if(width*height*16+compactProbeBytes>limit)throw Error('Image guide storage exceeds WebGPU adapter limit');
      const expected=preparedDry?.expected??preparedVertex?.expected??(prepared?prepared.expected:probePackedScene(scene,params,width,height,this._guided?{entranceRadius:CAPABILITY.portRadius+CAPABILITY.radialEpsilon}:undefined));
      // Decide from the actual packed material table, including Worker frames.
      if(shelter&&(preparedVertex||params.atmosphereF32||params.lightingF32||scene.materialFloatStride===12||denseParams))
        throw Error('Shelter materials require ordinary full-frame WebGPU R');
      const dryPipeline=preparedDry?await this.#dryPipeline(preparedDry,ensureDry):null;
      const shelterPipeline=!preparedDry&&shelter?await this.#shelterPipeline():null;
      const vertexPipeline=preparedVertex?await this.#vertexColorPipeline(scene):null;
      ensure?.();
      // Preserve a previously verified Rect frame while a different public
      // material/atmosphere pipeline compiles. The public lighting/Gaussian
      // lifecycle above already validates its own lazy routes before release.
      let departurePipeline=null;
      if(this.#rectActive&&!lightingPipeline&&!denseParams&&!vertexPipeline&&!shelterPipeline&&!dryPipeline){
        const oldPipeline=this.tracePipeline;
        try{await this.#materialPipeline(scene);ensure?.();await this.#atmospherePipeline(!!params.atmosphereF32);ensure?.();departurePipeline=this.tracePipeline;}
        finally{this.tracePipeline=oldPipeline;}
        this.#check();
      }
      if(!preparedDry&&!preparedVertex&&!prepared&&this.#rectRoute(frame))throw Error('RectLight route changed during upload preparation');
      ensure?.();
      this.#release();
      this._animationPlan=null;
      this.samples=0;
      if(dryPipeline)this.tracePipeline=dryPipeline;
      else if(shelterPipeline)this.tracePipeline=shelterPipeline;
      else if(vertexPipeline)this.tracePipeline=vertexPipeline;
      else if(lightingPipeline)this.tracePipeline=lightingPipeline;
      else if(denseParams){if(this._legacyTracePipeline)this.tracePipeline=this._legacyTracePipeline;}
      else if(departurePipeline)this.tracePipeline=departurePipeline;
      else {await this.#materialPipeline(scene);ensure?.();await this.#atmospherePipeline(!!params.atmosphereF32);ensure?.();}
      // Existing ordinary routes can await their material pipeline after
      // release; a late authored rectangle is an invalidated request, never
      // permission to present its old packed ordinary geometry.
      if(!preparedDry&&!preparedVertex&&!prepared){denyVertexColorOffline(frame,'ordinary material pipeline preparation');if(this.#rectRoute(frame))throw Error('RectLight route changed during material pipeline preparation');}
      this.width=width;this.height=height;
      this.canvas.width=width;this.canvas.height=height;
      this._params=params;this._expectedProbe=expected;this._probeFrame=frame;
      const flags=usage();
      this.#pushGpuScopes();
      let uploadError;
      try{
        this.context.configure({device:this.device,format:this.format,alphaMode:'opaque',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
        this.uniform=this.device.createBuffer({label:'frame parameters',size:params.f32.byteLength,usage:flags.UNIFORM|flags.COPY_DST});
        this.postUniform=this.device.createBuffer({label:'optical bloom post parameters',size:params.postF32.byteLength,usage:flags.UNIFORM|flags.COPY_DST});
        const tri=this.#buffer('triangles',scene.triangles),nodes=this.#buffer('BVH',scene.nodes),materials=this.#buffer('materials',scene.materials);
        this._sceneBuffers={triangles:tri,nodes,materials};
        const acc=this.#buffer('accumulation',null,width*height*16),guide=this.#buffer('normal/depth guides',null,width*height*16+compactProbeBytes,flags.COPY_SRC??0),aux=this.#buffer(this.diagnostics?'diagnostic aux layers':'linear albedo and luminance squared moment',null,auxBytes,this.diagnostics?(flags.COPY_SRC??0):0);
        this._output=this.device.createTexture({label:'persistent rendered frame',size:[width,height],format:this.format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
        this._guideBuffer=guide;
        this._diagnosticAuxBuffer=this.diagnostics?aux:null;
        const items=[this.uniform,tri,nodes,materials,acc,guide,aux];
        if(escapes)items.push(this.#buffer(this.traversalDetail==='directional-xz-ropes'?'threaded BVH directional ropes':'threaded BVH escapes',escapes));
        if(params.atmosphereF32){
          this.atmosphereUniform=this.device.createBuffer({label:'experimental atmosphere parameters',size:params.atmosphereF32.byteLength,usage:flags.UNIFORM|flags.COPY_DST});
          this.device.queue.writeBuffer(this.atmosphereUniform,0,params.atmosphereF32);items.push(this.atmosphereUniform);
        }
        if(params.lightingF32){
          this.lightingUniform=this.device.createBuffer({label:'extended lighting and volumetric parameters',size:params.lightingF32.byteLength,usage:flags.UNIFORM|flags.COPY_DST});
          this.device.queue.writeBuffer(this.lightingUniform,0,params.lightingF32);items.push(this.lightingUniform);
        }
        if(this._guided){this._guidedField=new GuidedField(this.device,this._guidedPipes,{uniform:this.uniform,tri,nodes,mat:materials,esc:items[7],width,height,generation:this._guidedGeneration});items.push(this._guidedField.field,this._guidedField.job);}
        this.traceGroup=this.device.createBindGroup({layout:this.tracePipeline.getBindGroupLayout(0),entries:items.map((buffer,binding)=>({binding,resource:{buffer}}))});
        const presentItems=[this.uniform,acc,guide,aux,this.postUniform];
        if(denseParams){
          const uniform=this.device.createBuffer({label:'Gaussian bloom coefficients',size:denseParams.f32.byteLength,usage:flags.UNIFORM|flags.COPY_DST});this._buffers.push(uniform);
          const h=this.#buffer('Gaussian bloom horizontal HDR',null,denseParams.bufferBytes),v=this.#buffer('Gaussian bloom vertical HDR',null,denseParams.bufferBytes);
          const group=(pipeline,source,dest)=>this.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[uniform,source,dest].map((buffer,binding)=>({binding,resource:{buffer}}))});
          this._denseBloom={uniform,params:denseParams,pipes:densePipes,horizontal:group(densePipes.horizontal,acc,h),vertical:group(densePipes.vertical,h,v)};
          presentItems.push(v);
        }
        this.presentGroup=this.device.createBindGroup({layout:this.#activePresentPipeline().getBindGroupLayout(0),entries:presentItems.map((buffer,binding)=>({binding,resource:{buffer}}))});
      }catch(error){uploadError=error;}
      const gpuError=await this.#popGpuScopes();
      if(uploadError||gpuError){this.#release();this.samples=0;throw uploadError??new Error('WebGPU allocation/configuration: '+gpuError.message);}
      this.#check();ensure?.();
      const sceneBytes=scene.triangles.byteLength+scene.nodes.byteLength+scene.materials.byteLength+(escapes?.byteLength??0);
      this.info={...this.info,sceneBytes,frameStorageBytes:width*height*52+compactProbeBytes+(this.diagnostics?auxBytes-width*height*16:0),tileSize:escapes?this._mobileSchedule.tileSize:null,tileBatch:escapes?this._mobileSchedule.tileBatch:null,postTileBatch:escapes?this._mobileSchedule.postTileBatch:null,compactProbe:!!escapes,pointLightCount:params.u32[44],triangleCount:scene.triangleCount,nodeCount:scene.nodeCount,materialCount:scene.materialCount,buildMs:scene.buildMs,uploadAndBuildMs:now()-start,totalSampleMs:0,lastSampleMs:0,totalTraceMs:this.mobileMode?0:null,lastTraceMs:this.mobileMode?0:null,totalFilterMs:this.mobileMode?0:null,lastFilterMs:this.mobileMode?0:null,animationOptimized:false,animationWriteBytes:0,geometryReused:false};
      if(denseParams){this.info.frameStorageBytes+=denseParams.extraBytes;this.#denseBloomInfo(denseParams);}
      else{delete this.info.gaussianBloom;delete this.info.lastDenseBloomPasses;delete this.info.lastDenseBloomWaits;}
      if(params.atmosphereF32){this.info.experimentalPhysicalAtmosphere=true;this.info.atmosphereUniformBytes=params.atmosphereF32.byteLength;}
      else {delete this.info.experimentalPhysicalAtmosphere;delete this.info.atmosphereUniformBytes;}
      if(lightingPipeline){this.info.extendedLighting=true;this.info.lightingUniformBytes=params.lightingF32.byteLength;const packedLighting=new Uint32Array(params.lightingF32.buffer,params.lightingF32.byteOffset,params.lightingF32.length);this.info.pointLightCount=packedLighting[0];this.info.extendedLightingLocalShadows=true;this.info.experimentalShaftApproximation=packedLighting[1]>0&&packedLighting[2]!==0;this.info.frameStorageBytes+=params.lightingF32.byteLength;}
      if(lightingPipeline&&denseParams)this.info.combinedLightBloom={pointLights:ext.length,extraBytes:params.lightingF32.byteLength+denseParams.extraBytes,traceUniformBytes:params.f32.byteLength,lightingUniformBytes:params.lightingF32.byteLength,postCoefficientBytes:denseParams.f32.byteLength};
      else delete this.info.combinedLightBloom;
      if(!lightingPipeline){delete this.info.extendedLighting;delete this.info.lightingUniformBytes;delete this.info.extendedLightingLocalShadows;delete this.info.experimentalShaftApproximation;}
      if(scene.materialModel===ENERGY_SUBSTRATE_MODEL){this.info.experimentalSubstrateEnergy=true;this.info.materialFloatStride=12;delete this.info.experimentalClearcoat;}
      else if(scene.materialFloatStride===12){this.info.experimentalClearcoat=true;this.info.materialFloatStride=12;delete this.info.experimentalSubstrateEnergy;}
      else {delete this.info.experimentalClearcoat;delete this.info.experimentalSubstrateEnergy;delete this.info.materialFloatStride;}
      if(this._guided){this.info.guidedEntrancePortGeneration=this._guidedGeneration;this.info.guidedEntrancePortGeometryKey=this._guidedKey;this.info.guidedEntrancePortVerifiedSample=0;this.info.guidedEntrancePortLastGate=null;this.info.frameStorageBytes+=this._guidedField.fieldBytes+4096*(64+32)+32+24+32;}
      if(preparedVertex){this.#vertexActive=true;this.info.geometryVerification=null;this.info.vertexColorRoute=scene.vertexColorMultiplier?'active-signed-delta-rgb8-f32-phase-v1':'validated-zero-stock';if(scene.vertexColorMultiplier)this.info.experimentalVertexColor=true;}
      ensure?.();
      if(notify)this.#status('frame-ready');
      return this;
  }
  /** Opt-in reuseKey is the caller's assertion that every visible object's
   * mesh, transform and material are identical to the last uploaded pose.
   * It must change for any geometry/material change. Never inferred from time. */
  #setDryFrame(frame,options){
    this.#check();dryOwnOptions(options,['width','height']);
    assertDryAuthored(frame);
    denyVertexColorOffline(frame,'dry domain');
    const route=this.#exclusiveFrameRoute(frame);assertShelterLiveFrame(frame,{});
    const env=frame.environment??{},cam=frame.camera??{};
    if(route.mode||finiteDryRequest(frame)||atmosphereFrameEnabled(frame)||clearcoatFrameEnabled(frame)||energySubstrateFrameEnabled(frame)||this.diagnostics||this.previewOptics||this._guided||
       cam.guidedEntrancePort||cam.guidedEntrancePortCertificate||cam.freeInspection||cam.medium&&cam.medium!=='air'||cam.shutter||(cam.aperture??0)>0||
       env.volumetricFog||env.volumetricClouds||env.caustics||env.vacuum||env.rasterLightBeams||
       frame.objects?.some(o=>o?.mesh&&o.visible!==false&&(o.material?.planarReflection||(o.material?.opacity??1)!==1||(o.material?.transmission??0)!==0||(o.material?.subsurface??0)!==0||(o.material?.clearcoat??0)!==0)))
      throw Error('Dry domain requires ordinary dry opaque ABI8 frame');
    const {width=this.canvas.width||640,height=this.canvas.height||360}=options;
    if(![width,height].every(x=>Number.isSafeInteger(x)&&x>0&&x<=this.info.maxDimension&&x<=this.device.limits.maxComputeWorkgroupsPerDimension*8))throw Error('Invalid dry domain dimensions');
    const start=now(),scene=buildGpuScene(frame),params=packGpuParams(frame,width,height,scene.nodeCount);
    assertShelterLiveScene(scene);
    const spec=specializeShelterDry(scene,params);
    if(!(params.postF32 instanceof Float32Array)||params.postF32.byteLength!==16)throw Error('Dry domain post ABI mismatch');
    const limit=Math.min(this.device.limits.maxStorageBufferBindingSize,this.device.limits.maxBufferSize);
    if([scene.triangles.byteLength,scene.nodes.byteLength,scene.materials.byteLength,width*height*16].some(n=>n>limit))throw Error('Dry domain exceeds GPU storage limits');
    const expected=probePackedScene(scene,params,width,height),captured={scene,params,expected,width,height,spec};
    this.cancelFinitePreparation();this.cancelOrdinaryWorkerPreparation();
    const generation=this._finiteGeneration,ensure=()=>{this.#check();if(generation!==this._finiteGeneration||this.traversalDetail!=='stack-near-first'||this.diagnostics||this.previewOptics||this._guided)throw Error('Dry domain preparation superseded or cancelled');};
    this.#dryPending=generation;
    const work=this.#enqueue(async()=>{
      let uploading=false;const prior={traceGroup:this.traceGroup,uniform:this.uniform,sceneBuffers:this._sceneBuffers,output:this._output};
      try{
        ensure();this.#status('building',{message:'Preparando dominio procedural…'});ensure();
        const fields={triangles:scene.triangles,nodes:scene.nodes,materials:scene.materials,params:params.f32,post:params.postF32};
        const hashes=Object.fromEntries(await Promise.all(Object.entries(fields).map(async([name,v])=>[name,await dryDigest(v)])));
        const sizes=Object.fromEntries(Object.entries(fields).map(([name,v])=>[name,v.byteLength]));
        const descriptor=Object.freeze({profile:DRY_DOMAIN_PROFILE,identity:spec.identity,domain:Object.freeze([...spec.domain]),admittedSuperset:Object.freeze([...spec.admittedSuperset]),traceHash:await dryDigest(spec.source),originalTraceHash:await dryDigest(spec.original),postHash:await dryDigest(presentWGSL),width,height,format:this.format,hashes:Object.freeze(hashes),sizes:Object.freeze(sizes)});
        const contentHash=await dryDigest(JSON.stringify(descriptor));ensure();
        uploading=true;await this.#uploadScene(null,scene,width,height,start,false,null,null,null,null,null,captured,ensure);ensure();
        this.#dryReceipt=Object.freeze({...descriptor,contentHash,generation});this.#status('frame-ready');ensure();return this;
      }catch(error){
        if(uploading&&(this.traceGroup!==prior.traceGroup||this.uniform!==prior.uniform||this._sceneBuffers!==prior.sceneBuffers||this._output!==prior.output)){this.#release();this.samples=0;this._outputSamples=0;}
        throw error;
      }
    });
    return work.finally(()=>{if(this.#dryPending===generation)this.#dryPending=null;});
  }
  async setFrame(frame,options={}){
    if(this.#dryDomain)return this.#setDryFrame(frame,options);
    const enabled=vertexColorOptIn(options),tagged=hasAuthoredVertexColor(frame);
    if(tagged||enabled)assertPlainVertexColorOptions(options);
    const {width:requestedWidth=this.canvas.width||640,height:requestedHeight=this.canvas.height||360,reuseKey=null}=options;
    let width=requestedWidth,height=requestedHeight;
    // Complete own-data route validation before any other transport inspection.
    const colors=tagged?vertexColorMultiplierRoute(frame,{enabled}):null;
    // Snapshot synchronously at invocation, before the queued task and any
    // callback. New requests supersede pending finite transactions.
    this.cancelFinitePreparation();this.cancelOrdinaryWorkerPreparation();
    const generation=this._finiteGeneration;
    if(colors){
      // Capture independent, validated geometry, uniform and CPU probe arrays
      // at invocation. Status callbacks/lazy shader compile cannot change the
      // already selected pose; new requests supersede its ownership generation.
      this.#check();
      if(this.traversalDetail!=='stack-near-first'||this.diagnostics||this.previewOptics||this._guided||reuseKey!==null||!this._legacyTracePipeline||this._baseClearcoatTrace!==traceWGSL)throw Error('Vertex RGB multiplier requires direct ordinary stock-fast R, no reuseKey');
      if(Reflect.ownKeys(options).some(k=>!['width','height','reuseKey','vertexColorExperiment'].includes(k)))throw Error('Unsupported Vertex RGB multiplier R still options');
      if(![width,height].every(x=>Number.isSafeInteger(x)&&x>0&&x<=this.info.maxDimension&&x<=this.device.limits.maxComputeWorkgroupsPerDimension*8))throw Error('Invalid Vertex RGB multiplier WebGPU dimensions');
      const start=now(),scene=buildGpuScene(frame,{vertexColorExperiment:true}),params=packGpuParamsPrefix(frame,width,height,scene.nodeCount);
      if(!!scene.vertexColorMultiplier!==vertexColorNeedsShader(colors)||scene.rectLight||scene.materialFloatStride!==undefined||params.f32.byteLength!==448||params.postF32.byteLength!==16)throw Error('Vertex RGB multiplier exclusive ABI8 mismatch');
      const expected=probePackedScene(scene,params,width,height),captured={scene,params,expected,width,height};
      const ensure=()=>{this.#check();if(generation!==this._finiteGeneration||this.traversalDetail!=='stack-near-first'||this.diagnostics||this.previewOptics||this._guided)throw Error('Vertex RGB multiplier R preparation superseded or cancelled');};
      this.#vertexPending=generation;
      const work=this.#enqueue(async()=>{
        let uploading=false;const prior={traceGroup:this.traceGroup,uniform:this.uniform,sceneBuffers:this._sceneBuffers,output:this._output};
        try{
          ensure();this.#status('building',{message:'Preparando geometría y color RGB por vértice…'});ensure();
          await Promise.resolve();ensure();uploading=true;
          await this.#uploadScene(null,scene,width,height,start,false,null,null,null,captured,ensure);ensure();
          this.#status('frame-ready');ensure();return this;
        }catch(error){
          if(uploading&&(this.traceGroup!==prior.traceGroup||this.uniform!==prior.uniform||this._sceneBuffers!==prior.sceneBuffers||this._output!==prior.output)){this.#release();this.samples=0;this._outputSamples=0;}
          throw error;
        }
      });
      return work.finally(()=>{if(this.#vertexPending===generation)this.#vertexPending=null;});
    }
    // Validate before the finite/Worker/diagnostic route can capture the frame.
    // Capture the active authored pack at invocation before the queued work,
    // status callbacks or lazy shader compile can yield to mutable callers.
    if(this.#rectRoute(frame)){
      const start=now(),prepared=this.#prepareRectangleFrame(frame,width,height,generation);
      this.#rectPending=generation;
      const work=this.#enqueue(async()=>{
        if(generation!==this._finiteGeneration)throw Error('RectLight frame preparation superseded or cancelled');
        this.#status('building',{message:'Preparando RectLight, geometría y BVH…'});
        await Promise.resolve(); // settle reentrant status microtasks
        return this.#uploadScene(frame,prepared.scene,prepared.width,prepared.height,start,true,null,null,prepared);
      });
      return work.finally(()=>{if(this.#rectPending===generation)this.#rectPending=null;});
    }
    const finiteTicket=createFiniteDryTicket(frame,{mode:'R',traversalDetail:this.traversalDetail,diagnostics:this.diagnostics,previewOptics:this.previewOptics,guided:this._guided});
    if(finiteTicket){
      this._finitePending=generation;
      return this.#enqueue(()=>this.#setFiniteDryFrame(finiteTicket,Math.floor(width),Math.floor(height),generation));
    }
    return this.#enqueue(async()=>{
      const start=now();
      width=Math.floor(width);height=Math.floor(height);
      denyVertexColorOffline(frame,'ordinary queued frame');
      const activeRoute=this.#exclusiveFrameRoute(frame),extLighting=activeRoute.ext,gaussian=activeRoute.gaussian;
      if(this.previewOptics==='straight-water'){const {assertStraightWaterInspectionFrame}=await import('./preview-water-transmission.js');try{assertStraightWaterInspectionFrame(frame);}catch(error){this.#release();this.samples=0;this._outputSamples=0;throw error;}}
      if(this._guided){this.#release();this.samples=0;this._outputSamples=0;this.info.guidedEntrancePortVerifiedSample=0;this.info.guidedEntrancePortLastGate=null;if(!frame.camera?.guidedEntrancePort||!frame.camera?.guidedEntrancePortCertificate)throw Error('Guided renderer requires exact certified camera');}
      else if(frame.camera?.guidedEntrancePort||frame.camera?.guidedEntrancePortCertificate)throw Error('Guided frame requires explicit renderer route');
      const atmosphere=atmosphereFrameEnabled(frame),substrate=energySubstrateFrameEnabled(frame),clearcoat=clearcoatFrameEnabled(frame);
      if(gaussian&&(this.diagnostics||this.previewOptics||this._guided||atmosphere||substrate||clearcoat))throw Error('Gaussian bloom requires ordinary full-frame R; experimental trace/diagnostic/inspection routes are outside scope');
      if(atmosphere&&(this.diagnostics||this.previewOptics||this._guided))throw Error('Atmosphere study requires ordinary full-frame R');
      if(extLighting&&(this.diagnostics||this.previewOptics||this._guided))throw Error('Extended lighting/volumetrics require ordinary full-frame R');
      if(substrate&&(this.diagnostics||this.previewOptics||this._guided))throw Error('Paired-Fresnel substrate unavailable in diagnostic/inspection renderer');
      if(clearcoat&&(this.diagnostics||this.previewOptics||this._guided))throw Error('Clearcoat study unavailable in diagnostic/inspection renderer');
      // Deliberately disable caller reuse keys for opt-in materials until all
      // parameter/cache contracts cover ABI12 and the shelter shader identity.
      const key=!this.#rectActive&&!this.#vertexActive&&!this._guided&&!shelterFrame(frame)&&!clearcoat&&!substrate&&!atmosphere&&!extLighting&&!this.info.extendedLighting&&typeof reuseKey==='string'&&reuseKey.length?reuseKey:null;
      if(key!==null&&key===this._reuseKey&&!this._animationPlan&&
         this.width===width&&this.height===height&&this._sceneBuffers&&this.uniform&&this.traceGroup&&this.presentGroup&&this._output&&!!gaussian===!!this._denseBloom){
        const params=packGpuParams(frame,width,height,this.info.nodeCount);
        if(gaussian){this._denseBloom.params=packDenseBloom(gaussian,width,height,params.f32[41],this.device.limits);this.#denseBloomInfo(this._denseBloom.params);}
        // Count zero overwrites all accumulation and guide storage in WGSL.
        this.samples=0;this._outputSamples=0;this._params=params;this._probeResult=null;this._probeFrame=frame;
        if(this._expectedProbe?.key!==cameraProbeKey(params))this._expectedProbe=null;
        this.info={...this.info,pointLightCount:params.u32[44],buildMs:0,uploadAndBuildMs:now()-start,totalSampleMs:0,lastSampleMs:0,totalTraceMs:this.mobileMode?0:null,lastTraceMs:this.mobileMode?0:null,totalFilterMs:this.mobileMode?0:null,lastFilterMs:this.mobileMode?0:null,
          animationOptimized:false,animationWriteBytes:0,geometryReused:true};
        this.#status('frame-ready');
        return this;
      }
      this._reuseKey=null;
      await this.#prepareAndUpload(frame,width,height,start,false,null,false,()=>this.#status('building',{message:'Preparando geometría y BVH…'}),activeRoute.mode);
      this._reuseKey=key;
      this.#status('frame-ready');
      return this;
    });
  }
  /** RESEARCH ONLY: selected worker owns authored frame generation, the
   * exact parameter snapshot and preparation. No arbitrary external packet
   * import, protected routes, free camera, animation, or reuseKey. */
  setOrdinaryWorkerFrame(client,options={}){
    if(this.#dryDomain)return Promise.reject(Error('Dry domain does not admit Workers'));
    const abort=()=>new DOMException('Ordinary Worker preparation cancelled','AbortError');
    let ownedParameters,time,parameters,width,height,signal;
    try{
      if(!options||Object.getPrototypeOf(options)!==Object.prototype||Reflect.ownKeys(options).some(k=>!['time','parameters','width','height','signal'].includes(k)||!Object.hasOwn(Object.getOwnPropertyDescriptor(options,k)??{},'value')))throw Error('Unsupported Worker still options');
      ({time,parameters,width=this.canvas.width||640,height=this.canvas.height||360,signal}=options);
      if(signal!=null&&!(signal instanceof AbortSignal))throw Error('Unsupported Worker still AbortSignal');
      if(signal?.aborted)throw abort();
      this.#check();if(this.traversal!=='threaded-compat'||this.diagnostics||this.previewOptics||this._guided||!Number.isFinite(time)||!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>this.info.maxDimension||height>this.info.maxDimension)throw Error('Ordinary compatible R Worker still only');
      // Synchronous snapshot before enqueue/status/worker response. No
      // caller-held parameter object may silently change the request.
      ownedParameters=snapshotGpuPackParameters(parameters);
    }catch(error){return Promise.reject(error);}
    this.cancelFinitePreparation();this.cancelOrdinaryWorkerPreparation();
    const generation=this._workerOrdinaryGeneration,traversalDetail=this.traversalDetail,controller=new AbortController();
    const pending={controller,generation};this._workerOrdinaryPending=pending;
    const onAbort=()=>controller.abort();signal?.addEventListener('abort',onAbort,{once:true});
    if(signal?.aborted)controller.abort();
    const ensure=()=>{this.#check();if(controller.signal.aborted||generation!==this._workerOrdinaryGeneration||pending!==this._workerOrdinaryPending||traversalDetail!==this.traversalDetail||this._guided||this.previewOptics||this.diagnostics)throw abort();};
    const work=this.#enqueue(async()=>{
      const start=now();let uploading=false;const prior={traceGroup:this.traceGroup,uniform:this.uniform,sceneBuffers:this._sceneBuffers,output:this._output};
      try{
        ensure();this.#status('building',{message:'Generando geometría y BVH en Worker de escena…'});ensure();
        const owned=await requestFrameGpuPack(client,{time,parameters:ownedParameters,width,height,traversalDetail},{signal:controller.signal});ensure();
        const bind=owned.binding;if(bind.filmId!==ownedParameters.projectId||bind.time!==time||bind.parameters.mode!==ownedParameters.mode||parameterSettingsKey(bind.parameters)!==parameterSettingsKey(ownedParameters)||bind.options.width!==width||bind.options.height!==height||bind.options.traversalDetail!==traversalDetail)throw Error('Worker R request binding changed before upload');
        // Queue ownership prevents other setFrame/sample commits during this
        // upload. Never announce frame-ready after a stale generation.
        uploading=true;
        await this.#uploadScene(null,owned.pack.scene,width,height,start,false,owned,ensure);ensure();
        this.#ordinaryReceipt=Object.freeze({generation,projectId:bind.filmId,moduleName:bind.moduleName,time,parameterMode:bind.parameters.mode,parameterKey:parameterSettingsKey(bind.parameters),width,height,traversalDetail,timings:Object.freeze({...owned.timings}),resultBytes:owned.resultBytes});
        this.info.workerOrdinaryPreparation={...this.#ordinaryReceipt,timings:{...this.#ordinaryReceipt.timings}};
        this.#status('frame-ready');ensure();return this;
      }catch(error){
        // A cancelled or failed upload must not leave the unverified worker
        // geometry sampleable. Old retained UI capture is separate; queued
        // renderer work starts only after this cleanup.
        if(uploading&&(this.traceGroup!==prior.traceGroup||this.uniform!==prior.uniform||this._sceneBuffers!==prior.sceneBuffers||this._output!==prior.output)){this.#release();this.samples=0;this._outputSamples=0;}
        throw error;
      }
    });
    return work.finally(()=>{signal?.removeEventListener('abort',onAbort);if(pending===this._workerOrdinaryPending)this._workerOrdinaryPending=null;});
  }
  /** Set a pose from a reusable, partitioned animation scene. Static uploads
   * are retained; changed dynamic buffers use validated byte ranges. */
  async setAnimationFrame(plan,index,{width=this.canvas.width||640,height=this.canvas.height||360}={}){
    if(this.#dryDomain)throw Error('Dry domain does not admit animation plans');
    if(typeof plan?.frame!=='function'||typeof plan.update!=='function')throw new Error('Invalid GPU animation plan');
    this.cancelFinitePreparation();this.cancelOrdinaryWorkerPreparation();
    const generation=this._finiteGeneration;
    // Capture an active authored pose at invocation, not after queued work or
    // a plan update. The caller cannot silently move it before preparation.
    const requestStart=now(),authored=denyVertexColorOffline(plan.frame(index),'animation'),authoredRect=this.#rectRoute(authored);
    if(this.#vertexActive)throw Error('Vertex RGB multiplier: animation unsupported after experimental still; load an ordinary still first');
    const preparedRect=authoredRect?this.#prepareRectangleFrame(authored,width,height,generation):null;
    if(preparedRect)this.#rectPending=generation;
    const work=this.#enqueue(async()=>{
      width=Math.floor(width);height=Math.floor(height);
      const start=preparedRect?requestStart:now();
      this._reuseKey=null;
      // Resolve the authored pose before a status callback or optimized plan
      // update could hide a late active descriptor behind old geometry.
      denyVertexColorOffline(authored,'animation');
      if(this.#vertexActive)throw Error('Vertex RGB multiplier: animation unsupported after experimental still; load an ordinary still first');
      if(!!this.#rectRoute(authored)!==!!preparedRect)throw Error('RectLight route changed before queued animation preparation');
      if(preparedRect||this.#rectActive){
        denyFiniteDryOffline(authored);
        if(generation!==this._finiteGeneration)throw Error('RectLight frame preparation superseded or cancelled');
        // Rect activation uses the exact original pair. Leaving Rect uses
        // the existing public full-frame control path (including old shafts,
        // Gaussian and independent finite/extended guards), never stale writes.
        if(!preparedRect)return this.#prepareAndUpload(authored,width,height,start,true,null,false,()=>this.#status('animation-fallback',{message:'RectLight: fotograma completo; sin caché optimizada'}));
        this.#status('animation-fallback',{message:'RectLight: fotograma completo; sin caché optimizada'});
        await Promise.resolve();
        if(generation!==this._finiteGeneration)throw Error('RectLight frame preparation superseded or cancelled');
        return await this.#uploadScene(authored,preparedRect.scene,width,height,start,true,null,null,preparedRect);
      }
      this.#status('building',{message:'Preparando geometría y BVH…'});
      if(this._guided)throw Error('Guided animation requires per-frame revalidation');
      if(this.previewOptics==='straight-water')throw Error('Straight-water diagnostic is a viewer-only frame route');
      if(this.traversal==='threaded-compat'){
        // Threaded escape indices depend on exact complete node topology.
        // Build each compatibility pose, retaining the desktop animation path.
        const frame=denyFiniteDryOffline(denyVertexColorOffline(plan.frame(index),'animation'));
        if(this.#rectRoute(frame))throw Error('RectLight route changed after authored animation pose selection');
        return this.#prepareAndUpload(frame,width,height,start,true,null,false,()=>this.#status('animation-fallback',{message:'BVH completa en modo compatible móvil'}));
      }
      const update=await plan.update(index);
      this.#check();
      if(!update)throw new Error('Invalid animation buffer update');
      if(update.optimized===false){
        const frame=denyFiniteDryOffline(denyVertexColorOffline(update.frame??plan.frame(index),'animation')),notifyFallback=()=>this.#status('animation-fallback',{message:update.reason});
        if(this.#rectRoute(frame))throw Error('RectLight route changed after authored animation pose selection');
        if(this.info.extendedLighting||extendedLightingRoute(frame,{diagnostics:this.diagnostics,previewOptics:this.previewOptics,guided:this._guided})||atmosphereFrameEnabled(frame)||energySubstrateFrameEnabled(frame)||clearcoatFrameEnabled(frame)||this._denseBloom||denseBloomRequested(frame.environment))return this.#prepareAndUpload(frame,width,height,start,true,null,false,notifyFallback);
        return this.#prepareAndUpload(frame,width,height,start,true,update.scene??null,true,notifyFallback);
      }
      if(!Array.isArray(update.writes))throw new Error('Invalid animation buffer update');
      const frame=denyVertexColorOffline(denyFiniteDryOffline(update.frame??plan.frame(index)),'animation');
      if(this.#rectRoute(frame))throw Error('RectLight route changed after authored animation pose selection');
      if(this._denseBloom||denseBloomRequested(frame.environment)){
        return this.#prepareAndUpload(frame,width,height,start,true,null,false,()=>this.#status('animation-fallback',{message:'Gaussian bloom: fotograma completo; sin caché optimizada'}));
      }
      if(this.info.extendedLighting||extendedLightingRoute(frame,{diagnostics:this.diagnostics,previewOptics:this.previewOptics,guided:this._guided})||atmosphereFrameEnabled(frame)||energySubstrateFrameEnabled(frame)||clearcoatFrameEnabled(frame)){
        return this.#prepareAndUpload(frame,width,height,start,true,null,false,()=>this.#status('animation-fallback',{message:'Parámetros experimentales: fotograma completo; sin caché optimizada'}));
      }
      if(frame.camera?.guidedEntrancePort||frame.camera?.guidedEntrancePortCertificate)throw Error('Guided animation requires explicit renderer and per-frame revalidation');
      const params=packGpuParams(frame,width,height,update.nodeCount);
      if(this._animationPlan!==plan||this.width!==width||this.height!==height||!this.uniform){
        await this.#uploadScene(frame,plan.initialScene,width,height,start,false);
        this._animationPlan=plan;
      }
      const prepared=[];
      for(const {buffer,offset,data} of update.writes){
        const target=this._sceneBuffers?.[buffer];
        if(!target||!Number.isSafeInteger(offset)||offset<0||offset%4||
          !(data instanceof ArrayBuffer||ArrayBuffer.isView(data))||!Number.isSafeInteger(data.byteLength)||data.byteLength%4||
          offset+data.byteLength>target.size)throw new Error('Invalid animation buffer byte range: '+buffer);
        if(data.byteLength)prepared.push({target,offset,data});
      }
      this.#pushGpuScopes();
      let writeError;
      try{
        for(const {target,offset,data} of prepared)this.device.queue.writeBuffer(target,offset,data);
      }catch(error){writeError=error;}
      const validation=await this.#popGpuScopes();
      if(writeError||validation){this.#release();this._animationPlan=null;this.samples=0;throw writeError??new Error(validation.message);}
      this.samples=0;this._outputSamples=0;this._params=params;this._expectedProbe=null;this._probeResult=null;this._probeFrame=frame;
      this.info={...this.info,pointLightCount:params.u32[44],triangleCount:update.triangleCount,nodeCount:update.nodeCount,
        materialCount:update.materialCount,buildMs:update.buildMs,uploadAndBuildMs:now()-start,totalSampleMs:0,lastSampleMs:0,totalTraceMs:this.mobileMode?0:null,lastTraceMs:this.mobileMode?0:null,totalFilterMs:this.mobileMode?0:null,lastFilterMs:this.mobileMode?0:null,
        geometryReused:false,animationOptimized:true,animationWriteBytes:prepared.reduce((n,x)=>n+x.data.byteLength,0)};
      this.#status('frame-ready');
      return this;
    });
    return preparedRect?work.finally(()=>{if(this.#rectPending===generation)this.#rectPending=null;}):work;
  }
  /** Preview-only cancellation is checked only at completed queue boundaries.
   * Incomplete accumulation/output is not a valid presented frame. */
  async #sampleCompatibility(count,baseSamples,present,filter,shouldCancel=null){
    const {tileSize,tileBatch}=this._mobileSchedule;
    const tiles=[...renderTiles(this.width,this.height,tileSize)];
    let computeWaits=0,computeTiles=0,lastProgress=now();const traceStart=now();
    const progress=(stage,data,force=false)=>{const at=now();if(force||at-lastProgress>=500){lastProgress=at;this.#status('sampling-progress',{stage,batchTarget:baseSamples+count,...data});}};
    const finishTrace=()=>{
      const traceMs=now()-traceStart;
      this.info.lastComputeTiles=computeTiles;this.info.lastComputeWaits=computeWaits;
      this.info.lastTraceMs=traceMs;this.info.totalTraceMs+=traceMs;
    };
    const noPost=()=>{this.info.lastPostTiles=0;this.info.lastPostPasses=0;this.info.lastPostWaits=0;this.info.lastFilterMs=0;if(this._denseBloom){this.info.lastDenseBloomPasses=0;this.info.lastDenseBloomWaits=0;}};
    const cancelTrace=()=>{finishTrace();noPost();return true;};
    if(shouldCancel?.())return cancelTrace();
    for(let i=0;i<count;i++){
      this._params.u32[38]=baseSamples+i;
      let gate=null;if(this._guided){this._params.f32[42]=0;this._params.f32[43]=0;this.device.queue.writeBuffer(this.uniform,0,this._params.f32);gate=await this._guidedField.prepareSample(baseSamples+i);this.#check();if(shouldCancel?.())return cancelTrace();}
      for(let j=0;j<tiles.length;j++){
        this.#check();const tile=tiles[j];
        this._params.f32[42]=tile.x;this._params.f32[43]=tile.y;
        // writeBuffer and submit operations are ordered on the same queue:
        // each tile sees its own coordinates, never the last CPU update.
        this.device.queue.writeBuffer(this.uniform,0,this._params.f32);
        const enc=this.device.createCommandEncoder();
        const pass=enc.beginComputePass();pass.setPipeline(this.tracePipeline);pass.setBindGroup(0,this.traceGroup);
        pass.dispatchWorkgroups(Math.ceil(tile.width/8),Math.ceil(tile.height/8));pass.end();
        this.device.queue.submit([enc.finish()]);computeTiles++;
        if((j+1)%tileBatch===0||j===tiles.length-1){
          await this.device.queue.onSubmittedWorkDone();this.#check();computeWaits++;
          // All submitted tiles are complete. Never abandon in-flight GPU work.
          if(shouldCancel?.())return cancelTrace();
          progress('compute',{tile:j+1,tiles:tiles.length,sample:baseSamples+i+1,completedSamples:baseSamples+i+(j===tiles.length-1?1:0),completedTiles:i*tiles.length+j+1,totalTiles:count*tiles.length},i===count-1&&j===tiles.length-1);
          if(shouldCancel?.())return cancelTrace();
        }
      }
      if(gate){this.info.guidedEntrancePortVerifiedSample=baseSamples+i+1;this.info.guidedEntrancePortLastGate=gate;}
    }
    finishTrace();
    if(!filter){noPost();return false;}
    if(shouldCancel?.()){noPost();return true;}
    return await this.#filterCompatibility(present,progress,baseSamples+count,shouldCancel);
  }
  async #filterCompatibility(present,progress=()=>{},completedSamples=this.samples,shouldCancel=null){
    const {tileSize,postTileBatch}=this._mobileSchedule;
    const tiles=[...renderTiles(this.width,this.height,tileSize)];
    let postPasses=0,postTiles=0;const filterStart=now();
    const finishFilter=()=>{
      this.info.lastFilterMs=now()-filterStart;this.info.totalFilterMs+=this.info.lastFilterMs;
      this.info.lastPostTiles=postTiles;
      this.info.lastPostPasses=postPasses;
      this.info.lastPostWaits=postPasses;
    };
    // Postfilter has the same absolute fragment coordinates and read-only
    // input as the full-screen pass. Group adjacent scissored tiles in one
    // pass; this saves load/store cycles and waits without changing pixels.
    this._params.f32[42]=0;this._params.f32[43]=0;
    this.device.queue.writeBuffer(this.uniform,0,this._params.f32);
    if(this._denseBloom){this.info.lastDenseBloomPasses=0;this.info.lastDenseBloomWaits=0;}
    if(shouldCancel?.()){finishFilter();return true;}
    if(this._denseBloom){
      // Entire H pass, then entire V pass, each awaited. Do not recompute the
      // PSF per scissored tile or expose stale/partial retained output.
      this.device.queue.writeBuffer(this._denseBloom.uniform,0,this._denseBloom.params.f32);
      for(const axis of ['horizontal','vertical']){
        this.#check();const enc=this.device.createCommandEncoder();this.#encodeDenseBloom(enc,axis);
        this.device.queue.submit([enc.finish()]);await this.device.queue.onSubmittedWorkDone();this.#check();
        this.info.lastDenseBloomPasses++;this.info.lastDenseBloomWaits++;
        if(shouldCancel?.()){finishFilter();return true;}
      }
    }
    for(let i=0;i<tiles.length;i+=postTileBatch){
      this.#check();const end=Math.min(i+postTileBatch,tiles.length);
      const enc=this.device.createCommandEncoder();
      const render=enc.beginRenderPass({colorAttachments:[{view:this._output.createView(),loadOp:i===0?'clear':'load',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
      render.setPipeline(this.#activePresentPipeline());render.setBindGroup(0,this.presentGroup);
      for(let j=i;j<end;j++){
        const tile=tiles[j];render.setScissorRect(tile.x,tile.y,tile.width,tile.height);render.draw(3);
      }
      render.end();
      if(end===tiles.length&&present)enc.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);
      this.device.queue.submit([enc.finish()]);
      await this.device.queue.onSubmittedWorkDone();this.#check();postPasses++;postTiles=end;
      // The public cancellation option is legal only with present:false, so
      // even a partially filtered hidden texture is never copied to canvas.
      if(shouldCancel?.()){finishFilter();return true;}
      progress('post',{tile:end,tiles:tiles.length,sample:completedSamples,completedSamples,completedTiles:end,totalTiles:tiles.length},end===tiles.length);
      if(shouldCancel?.()){finishFilter();return true;}
    }
    finishFilter();
    return false;
  }
  async sample(count=1,{present=true,filter=true,shouldCancel=null}={}){
    if(!Number.isInteger(count)||count<1||count>4096)throw new Error('Invalid sample count');
    if(this._guided&&present!==false)throw Error('Guided sample must remain hidden until geometry verification and explicit presentation');
    if(this.previewOptics==='straight-water'&&present!==false)throw Error('Diagnostic sample must remain hidden until geometry verification and explicit presentation');
    if(shouldCancel!==null&&(typeof shouldCancel!=='function'||present!==false||!this.supportsPreviewCancellation))throw new Error('Preview cancellation requires compatible non-present non-diagnostic sampling');
    return this.#enqueue(async()=>{
      const dryReceipt=this.#dryDomain?this.getDryDomainReceipt():null;this.#assertDryReceipt(dryReceipt);
      if(!this.traceGroup||!this.uniform)throw new Error('Call setFrame before sample');
      if(this.diagnostics&&(count!==1||this.samples!==0))throw Error('Diagnostic rendering requires exactly one sample per pose');
      const start=now(),baseSamples=this.samples;present=!!present&&!!filter;
      this.#status('sampling',this.traversal==='threaded-compat'?{message:'Calculando por bloques WebGPU de '+this._mobileSchedule.tileSize+'×'+this._mobileSchedule.tileSize+' · modo '+this.mobileMode+'…'}:{});
      this.#assertDryReceipt(dryReceipt);
      // Each sample has ordered uniform data; present only after the final
      // pass. Bound outstanding submissions to eight for device safety.
      this.#pushGpuScopes();
      let sampleError,cancelled=false;
      try{
        this.device.queue.writeBuffer(this.postUniform,0,this._params.postF32);
        if(this._denseBloom){this.info.lastDenseBloomPasses=0;this.info.lastDenseBloomWaits=0;}
        if(this.lightingUniform&&this._params.lightingF32)this.device.queue.writeBuffer(this.lightingUniform,0,this._params.lightingF32);
        if(this.traversal==='threaded-compat'){cancelled=await this.#sampleCompatibility(count,baseSamples,this._guided?false:present,this._guided?false:filter,shouldCancel);}
        else for(let i=0;i<count;i++){
          this.#check();this.#assertDryReceipt(dryReceipt);
          this._params.u32[38]=baseSamples+i;
          this.device.queue.writeBuffer(this.uniform,0,this._params.f32);
          const encoder=this.device.createCommandEncoder();
          const pass=encoder.beginComputePass();
          pass.setPipeline(this.tracePipeline);pass.setBindGroup(0,this.traceGroup);
          pass.dispatchWorkgroups(Math.ceil(this.width/8),Math.ceil(this.height/8));pass.end();
          if(i===count-1&&filter){
            this.#encodeDenseBloomPair(encoder);
            const render=encoder.beginRenderPass({colorAttachments:[{view:this._output.createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
            render.setPipeline(this.#activePresentPipeline());render.setBindGroup(0,this.presentGroup);render.draw(3);render.end();
            if(present)encoder.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);
          }
          this.device.queue.submit([encoder.finish()]);
          if(i%8===7||i===count-1){
            await this.device.queue.onSubmittedWorkDone();this.#check();this.#assertDryReceipt(dryReceipt);
          }
        }
      }catch(error){sampleError=error;}
      finally{this._params.f32[42]=0;this._params.f32[43]=0;}
      let validation=await this.#popGpuScopes();
      // Guided trace and all sample gates must succeed, including scoped GPU
      // errors, before the retained texture is filtered. It stays hidden until
      // verifyFrame and a separate present call.
      if(this._guided&&!sampleError&&!validation&&!cancelled&&filter){
        this.#pushGpuScopes();try{cancelled=await this.#filterCompatibility(false,()=>{},baseSamples+count,shouldCancel);}catch(e){sampleError=e;}
        validation=await this.#popGpuScopes();
      }
      if(this.#dryDomain&&this.getDryDomainReceipt()!==dryReceipt)sampleError=sampleError??Error('Dry domain sample superseded');
      if(sampleError||validation){
        // A failed pass can leave accumulation inconsistent. Never report
        // stale samples; a retry starts at zero and rewrites guides.
        this.samples=0;this._outputSamples=0;this._probeResult=null;if(this._guided){this.info.guidedEntrancePortVerifiedSample=0;this.info.guidedEntrancePortLastGate=null;}
        throw sampleError??new Error(validation.message);
      }
      if(cancelled){
        // No exception: queue error handling would invalidate the still-valid
        // immutable geometry key. Queue is complete; next sample index 0
        // overwrites all accum/guide/aux storage before it can be presented.
        this.samples=0;this._outputSamples=0;this._probeResult=null;this._params.u32[38]=0;if(this._guided){this.info.guidedEntrancePortVerifiedSample=0;this.info.guidedEntrancePortLastGate=null;}
        this.info.geometryVerification=null;this.info.cancelledPreviewMs=now()-start;
        this.#status('preview-cancelled',{presented:false,filtered:false,outputSamples:0,geometryRetained:true});
        return this;
      }
      this.samples=baseSamples+count;if(filter)this._outputSamples=this.samples;
      this.info.lastSampleMs=(now()-start)/count;
      this.info.totalSampleMs+=now()-start;
      this.#status('sample-ready',{presented:!!present,filtered:!!filter,outputSamples:this._outputSamples});this.#assertDryReceipt(dryReceipt);
      return this;
    });
  }
  /** Apply the same final postfilter to all already-completed samples.
   * Useful after pausing an accumulation-only batch. No ray is retraced. */
  async filterAccumulation({present=true}={}){
    if(this._guided&&present!==false)throw Error('Guided filter must remain hidden until verification and explicit presentation');
    if(this.previewOptics==='straight-water'&&present!==false)throw Error('Diagnostic filter must remain hidden until verification and explicit presentation');
    return this.#enqueue(async()=>{
      const dryReceipt=this.#dryDomain?this.getDryDomainReceipt():null;this.#assertDryReceipt(dryReceipt);
      if(!this.samples||!this.uniform||!this._output)throw Error('No completed physical samples to filter');
      if(this._guided&&this.info.guidedEntrancePortVerifiedSample!==this.samples)throw Error('Current guided sample is not sealed');
      if(this._outputSamples===this.samples&&!present)return this;
      this.#pushGpuScopes();let error;
      try{
        this._params.u32[38]=this.samples-1;this.device.queue.writeBuffer(this.postUniform,0,this._params.postF32);
        if(this.traversal==='threaded-compat')await this.#filterCompatibility(present);
        else{
          this.device.queue.writeBuffer(this.uniform,0,this._params.f32);
          const enc=this.device.createCommandEncoder();
          this.#encodeDenseBloomPair(enc);
          const render=enc.beginRenderPass({colorAttachments:[{view:this._output.createView(),loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
          render.setPipeline(this.#activePresentPipeline());render.setBindGroup(0,this.presentGroup);render.draw(3);render.end();
          if(present)enc.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);
          this.device.queue.submit([enc.finish()]);await this.device.queue.onSubmittedWorkDone();this.#check();
        }
      }catch(e){error=e;}
      const gpuError=await this.#popGpuScopes();this.#assertDryReceipt(dryReceipt);
      if(error||gpuError){this._outputSamples=0;throw error??new Error(gpuError.message);}
      this._outputSamples=this.samples;this.#status('sample-ready',{presented:!!present,filtered:true,outputSamples:this._outputSamples});
      return this;
    });
  }
  /** Verify actual first-hit guide depths at a deterministic pixel grid.
   * CPU ray tests identify expected geometry without keeping large scene
   * buffers alive. Cached until a new pose or failed accumulation. */
  async verifyFrame(){
    try{
      return await this.#enqueue(async()=>{
        const dryReceipt=this.#dryDomain?this.getDryDomainReceipt():null;this.#assertDryReceipt(dryReceipt);
        if(this._probeResult)return this._probeResult;
        let expected=this._expectedProbe;const indices=expected?.indices??probePixels(this.width,this.height);
        const common={pixelCount:indices.length,expectedHitPixels:expected?.expectedHitPixels??null,
          expectedHitFraction:expected?expected.expectedHitPixels/indices.length:null,traversal:this.traversal,readback:this.traversal==='threaded-compat'?'compact':'sparse'};
        const unavailable=reason=>({...common,status:'unavailable',hitPixels:null,hitFraction:null,maskStatus:'not-compared',maskMatches:null,missingHitPixels:null,unexpectedHitPixels:null,reason});
        if(!this.samples||!this._guideBuffer||!indices.length)return unavailable('No completed physical sample');
        if(this._guided&&this.info.guidedEntrancePortVerifiedSample!==this.samples)return unavailable('Current guided sample is not sealed');
        this.#pushGpuScopes();
        let buffer=null,depths=null,readError;
        try{
          const compact=this.traversal==='threaded-compat';
          buffer=this.device.createBuffer({label:'geometry verification readback',size:indices.length*(compact?16:4),usage:usage().COPY_DST|usage().MAP_READ});
          const enc=this.device.createCommandEncoder();
          if(compact)enc.copyBufferToBuffer(this._guideBuffer,this.width*this.height*16,buffer,0,indices.length*16);
          else for(let i=0;i<indices.length;i++)enc.copyBufferToBuffer(this._guideBuffer,indices[i]*16+12,buffer,i*4,4);
          this.device.queue.submit([enc.finish()]);
          await this.device.queue.onSubmittedWorkDone();this.#check();
          await buffer.mapAsync(GPUMapMode.READ);this.#check();
          const values=new Float32Array(buffer.getMappedRange());
          depths=compact?Float32Array.from({length:indices.length},(_,i)=>values[i*4+3]):values.slice();
          buffer.unmap();
        }catch(e){readError=e;}
        finally{buffer?.destroy();}
        const gpuError=await this.#popGpuScopes();this.#assertDryReceipt(dryReceipt);
        if(readError||gpuError){const detail=(readError??gpuError).message;if(/device.*lost|lost.*device/i.test(detail))this._lost=detail;return unavailable('GPU depth readback failed: '+detail);}
        let comparison=compareFirstHitProbe(depths,expected);
        const strict=!!(this.#dryDomain||this.#vertexActive||this._guided||this.previewOptics==='straight-water'||this.diagnostics||this._params?.atmosphereF32||this.info.finiteVolume||this.#rectActive);
        // Ordinary camera-only/reused animation poses deliberately drop the
        // CPU mask to avoid rebuilding a BVH. Preserve their legacy presence
        // check. Exact diagnostic routes re-establish their CPU mask after a
        // changed camera even when positive GPU hits exist; no GPU reupload.
        // Guided certification always requires its original exact mask.
        if(!comparison.invalid&&!expected&&this._probeFrame&&!this._guided&&(strict||!comparison.hitPixels)){
          try{expected=probePackedScene(buildEnergySubstrateScene(this._probeFrame),this._params,this.width,this.height);this._expectedProbe=expected;comparison=compareFirstHitProbe(depths,expected);}catch{}
        }
        const {hitPixels,invalid,maskStatus,maskMatches,missingHitPixels,unexpectedHitPixels}=comparison;
        const result={...common,expectedHitPixels:expected?.expectedHitPixels??null,
          expectedHitFraction:expected?expected.expectedHitPixels/indices.length:null,hitPixels,hitFraction:hitPixels/indices.length,
          maskStatus,maskMatches,missingHitPixels,unexpectedHitPixels};
        // Strict means agreement, not a diagnosis of a scene defect. CPU
        // and GPU independent arithmetic can disagree at geometric edges.
        const disagreement='CPU/GPU packed center-ray masks differ: '+maskMatches+'/'+indices.length+' agree, '+missingHitPixels+' expected hits missing, '+unexpectedHitPixels+' unexpected hits. Cause not established; geometry mask unverified.';
        if(invalid){this._probeResult={...result,status:'unavailable',reason:'GPU returned '+invalid+' invalid first-hit depths'};}
        else if(strict&&maskStatus==='mismatch'){this._probeResult={...result,status:'unavailable',reason:disagreement};}
        else if(strict&&maskStatus!=='match'){this._probeResult={...result,status:'unavailable',reason:'Exact packed center-ray CPU expectation unavailable'};}
        else if(hitPixels>0){this._probeResult={...result,status:'ok',reason:maskStatus==='match'?'CPU/GPU packed center-ray first-hit masks agree':maskStatus==='mismatch'?disagreement:'GPU first-hit presence detected; CPU mask not compared'};}
        else if(expected?.expectedHitPixels>0){this._probeResult={...result,status:'empty-geometry',reason:'CPU predicts visible geometry but GPU reported only sky rays'};}
        else if(maskStatus==='match'&&expected?.expectedHitPixels===0){this._probeResult={...result,status:'sky-only',reason:'CPU and GPU both report sky-only rays on the probe grid'};}
        else{this._probeResult={...result,status:'unavailable',reason:'GPU reports only sky; no CPU expectation for this changed pose'};}
        this.info={...this.info,geometryVerification:this._probeResult};
        return this._probeResult;
      });
    }catch(error){return {status:'unavailable',hitPixels:null,hitFraction:null,pixelCount:0,expectedHitPixels:null,expectedHitFraction:null,traversal:this.traversal,maskStatus:'not-compared',maskMatches:null,missingHitPixels:null,unexpectedHitPixels:null,reason:String(error?.message??error)};}
  }
  /** Present the retained physical frame after the host reveals its canvas.
   * Useful on mobile where a hidden swapchain may be discarded by compositor.
   * Does not trace, filter, change sample count, or read back into CPU memory.
   */
  async present(){
    return this.#enqueue(async()=>{
      const dryReceipt=this.#dryDomain?this.getDryDomainReceipt():null;this.#assertDryReceipt(dryReceipt);
      if(!this.samples||!this._output)throw new Error('No rendered sample to present');
      if(this._guided&&(this.info.guidedEntrancePortVerifiedSample!==this.samples||this._probeResult?.status!=='ok'))throw Error('Guided presentation requires a sealed sample and verified geometry');
      if(this.previewOptics==='straight-water'&&!['ok','sky-only'].includes(this._probeResult?.status))throw Error('Diagnostic presentation requires verified geometry');
      if(this._outputSamples!==this.samples)throw Error('Retained image is stale; filterAccumulation before presenting');
      this.#pushGpuScopes();
      let error;
      try{
        const encoder=this.device.createCommandEncoder();
        encoder.copyTextureToTexture({texture:this._output},{texture:this.context.getCurrentTexture()},[this.width,this.height]);
        this.device.queue.submit([encoder.finish()]);
        await this.device.queue.onSubmittedWorkDone();
        this.#check();
      }catch(e){error=e;}
      const gpuError=await this.#popGpuScopes();this.#assertDryReceipt(dryReceipt);
      if(error||gpuError)throw error??new Error('WebGPU presentation: '+gpuError.message);
      this.#status('presented');
      return this;
    });
  }
  /** Read back a durable rendered frame, independent of canvas swapchain lifetime. */
  async captureCanvas(){
    return this.#enqueue(async()=>{
      const dryReceipt=this.#dryDomain?this.getDryDomainReceipt():null;this.#assertDryReceipt(dryReceipt);
      if(this.previewOptics==='straight-water')throw Error('El diagnóstico de transmisión no es una captura de cine; usa el render físico del mismo ángulo');
      if(!this.samples||!this._output)throw new Error('No rendered sample to capture');
      if(this._guided&&(this.info.guidedEntrancePortVerifiedSample!==this.samples||this._probeResult?.status!=='ok'))throw Error('Guided capture requires a sealed sample and verified geometry');
      if(this._outputSamples!==this.samples)throw Error('Retained image is stale; filterAccumulation before capturing');
      const width=this.width,height=this.height,bytesPerRow=Math.ceil(width*4/256)*256;
      this.#pushGpuScopes();
      let buffer=null,pixels=null,captureError;
      try{
        buffer=this.device.createBuffer({size:bytesPerRow*height,usage:usage().COPY_DST|usage().MAP_READ});
        const encoder=this.device.createCommandEncoder();
        encoder.copyTextureToBuffer({texture:this._output},{buffer,bytesPerRow,rowsPerImage:height},[width,height]);
        this.device.queue.submit([encoder.finish()]);
        await buffer.mapAsync(GPUMapMode.READ);
        this.#check();
        const source=new Uint8Array(buffer.getMappedRange());
        pixels=new Uint8ClampedArray(width*height*4);
        const bgra=this.format.startsWith('bgra');
        for(let y=0;y<height;y++)for(let x=0;x<width;x++){
          const i=y*bytesPerRow+x*4,j=(y*width+x)*4;
          pixels[j]=source[i+(bgra?2:0)];pixels[j+1]=source[i+1];
          pixels[j+2]=source[i+(bgra?0:2)];pixels[j+3]=255;
        }
        buffer.unmap();
      }catch(error){captureError=error;}
      finally{buffer?.destroy();}
      const gpuError=await this.#popGpuScopes();this.#assertDryReceipt(dryReceipt);
      if(captureError||gpuError)throw captureError??new Error('WebGPU readback: '+gpuError.message);
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Unable to allocate capture canvas');
      ctx.putImageData(new ImageData(pixels,width,height),0,0);
      return canvas;
    });
  }
  /** Read the actual first-hit guide and diagnostic aux storage. One-sample
   * only: the layer semantics are per primary ray, not averages of material
   * IDs or normals. The compatibility compact probe tail is excluded. No
   * extra GPU context or re-trace; returned arrays own their CPU copies. */
  async captureDiagnosticBuffers(){
    return this.#enqueue(async()=>{
      if(!this.diagnostics)throw Error('Diagnostic mode was not enabled');
      if(this.samples!==1||!this._guideBuffer||!this._diagnosticAuxBuffer)throw Error('Complete exactly one diagnostic sample before readback');
      if(!['ok','sky-only'].includes(this._probeResult?.status))throw Error('Diagnostic geometry must pass verifyFrame before readback');
      const {width,height,samples}=this,n=width*height;
      const guideBytes=n*16,auxBytes=n*16*GPU_DIAGNOSTIC_AUX_LAYERS;
      this.#pushGpuScopes();let staging=[],guides,aux,error;
      try{
        const flags=usage();
        for(const [label,size] of [['diagnostic guide readback',guideBytes],['diagnostic aux readback',auxBytes]])staging.push(this.device.createBuffer({label,size,usage:flags.COPY_DST|flags.MAP_READ}));
        const enc=this.device.createCommandEncoder();
        enc.copyBufferToBuffer(this._guideBuffer,0,staging[0],0,guideBytes);
        enc.copyBufferToBuffer(this._diagnosticAuxBuffer,0,staging[1],0,auxBytes);
        this.device.queue.submit([enc.finish()]);await this.device.queue.onSubmittedWorkDone();this.#check();
        // Sequential mapping keeps failure handling deterministic on phones.
        const read=async b=>{await b.mapAsync(GPUMapMode.READ);try{this.#check();return new Float32Array(b.getMappedRange()).slice();}finally{b.unmap();}};
        guides=await read(staging[0]);aux=await read(staging[1]);
        if(guides.length!==n*4||aux.length!==n*4*GPU_DIAGNOSTIC_AUX_LAYERS||!guides.every(Number.isFinite)||!aux.every(Number.isFinite))throw Error('Diagnostic GPU readback contained invalid or incomplete values');
        for(let i=3;i<guides.length;i+=4)if(!(guides[i]===-1||guides[i]>0))throw Error('Diagnostic GPU readback contained invalid first-hit depth');
        const indices=this._expectedProbe?.indices??probePixels(width,height);
        const comparison=compareFirstHitProbe(Array.from(indices,pixel=>guides[pixel*4+3]),this._expectedProbe);
        if(comparison.maskStatus!=='match'||comparison.hitPixels!==this._probeResult.hitPixels)throw Error('Diagnostic full guide did not match verified GPU geometry probe');
      }catch(e){error=e;}
      finally{for(const b of staging)b.destroy();}
      const gpuError=await this.#popGpuScopes();
      if(error||gpuError)throw error??new Error('WebGPU diagnostic readback: '+gpuError.message);
      this.#check();return {width,height,samples,guides,aux,auxLayers:GPU_DIAGNOSTIC_AUX_LAYERS};
    });
  }
  async capture(){
    const canvas=await this.captureCanvas();
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('Canvas capture failed')),'image/png'));
  }
  dispose(){
    if(this.disposed)return;
    this.disposed=true;this.cancelFinitePreparation();this.cancelOrdinaryWorkerPreparation();this.#release();
    this.#dryPipelines.clear();if(this.#dryDomain){this.tracePipeline=null;this.presentPipeline=null;}
    try{this.context.unconfigure();}catch{}
    try{this.device.destroy();}catch{}
  }
}
