/** Bounded finite dry normal render admission and privately owned frame packing.
 * This is deterministic ownership, not a hostile-JS sandbox. */
import {finiteFogConfig} from "./finite-medium-config.js";
import {FINITE_DRY_PROFILE,FINITE_VOLUME_KEYS,finiteTaggedVolume} from './finite-medium-tag.js';
export {FINITE_DRY_PROFILE} from './finite-medium-tag.js';
import {normalizeExtendedLights,assertExtendedPackedScene,packNormalizedExtendedLights} from "./extended-lighting.js";
import {buildGpuScene} from "./gpu-scene.js";
import {buildBvhDirectionalEscapes,probePackedScene} from "./gpu-compat.js";
import {packDenseBloom} from "./bloom-gaussian.js";
export const FINITE_DRY_MAX_TRIANGLES=12000;
const MAX_COPY=8*1024*1024;
const TYPED_PROTO=Object.getPrototypeOf(Float32Array.prototype);
const typedGet=(x,k)=>Object.getOwnPropertyDescriptor(TYPED_PROTO,k).get.call(x);
const TICKET=new WeakMap(),PACKED=new WeakMap();
const finite=(x,a,b)=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b&&Number.isFinite(Math.fround(x));
const own=(o,k)=>Object.hasOwn(o??{},k);
const plain=x=>x&&typeof x==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const fail=m=>{throw RangeError('Extended lighting/C65 finite dry volume: '+m)};
const check=(x,m)=>{if(!x)fail(m)};
const data=(o,k)=>{
 const d=Object.getOwnPropertyDescriptor(o??{},k);
 if(!d){check(!(k in Object(o??{})),'inherited '+k);return undefined;}
 check(d.enumerable&&own(d,'value'),'own data '+k);return d.value;
};
const exact=(x,allowed,required=[])=>{
 check(plain(x),'plain own descriptor required');
 const d=Object.getOwnPropertyDescriptors(x),keys=Reflect.ownKeys(x);
 check(keys.every(k=>typeof k==='string'&&allowed.includes(k)&&d[k].enumerable&&own(d[k],'value'))&&required.every(k=>own(d,k)),'unsupported/missing/accessor descriptor');
};
const shape=(v,n)=>Array.isArray(v)&&v.length===n;
const vec=(v,min,max)=> (shape(v,3)||((v instanceof Float32Array||v instanceof Float64Array)&&v.length===3))&&Array.from(v).every(x=>finite(x,min,max));
const dir=v=>vec(v,-1e4,1e4)&&Math.hypot(...v)>1e-8;
const off=v=>v===undefined||v===null||v===false||v===0||(plain(v)&&Object.getOwnPropertyDescriptor(v,'enabled')?.value===false);
const volumeKeys=FINITE_VOLUME_KEYS;
/** Only a public explicit profile selects this finite route. Public legacy
 * true/untagged shaft descriptors remain a distinct separately guarded route.
 * Do not invoke getters while checking whether a new route was requested. */
export function finiteDryRequest(frame){
 if(frame==null||typeof frame!=='object')return null;
 const env=data(frame,'environment');if(env===undefined||env===null||typeof env!=='object')return null;
 const v=data(env,'volumetricFog'),tag=finiteTaggedVolume(v);
 if(!tag)return null;
 check(plain(env),'finite environment and volume must be own data');
 if(!tag.active)return null;
 return v;
}
/** Build a strict plain graph with privately owned typed-array copies. Typed
 * buffers cannot be Object.freeze'd; keep them inaccessible to public ticket.
 * Preserve duplicate authored mesh/attribute aliasing without sharing owner
 * input bytes. Reject cycles, accessors, custom subclasses and SharedArrayBuffer.
 * This is deterministic ownership, not a sandbox for malicious Proxy code. */
function snapshotFrame(root){
 const memo=new WeakMap(),path=new WeakSet();let copied=0,objects=0;
 function clone(x){
  if(x===null||x===undefined||typeof x==='string'||typeof x==='boolean')return x;
  if(typeof x==='number'){check(Number.isFinite(x),'nonfinite authored data');return x;}
  check(typeof x==='object','unsupported authored data');
  check(!path.has(x),'cyclic authored frame');
  if(memo.has(x))return memo.get(x);
  check(++objects<=100000,'object-copy cap');path.add(x);let out;
  if(ArrayBuffer.isView(x)){
   check([Float32Array.prototype,Float64Array.prototype,Uint32Array.prototype].includes(Object.getPrototypeOf(x)),'typed data prototype');
   const length=typedGet(x,'length'),buffer=typedGet(x,'buffer');
   copied+=typedGet(x,'byteLength');check(copied<=MAX_COPY,'typed data cap before enumeration/copy');
   check(buffer instanceof ArrayBuffer&&Object.getPrototypeOf(buffer)===ArrayBuffer.prototype&&Reflect.ownKeys(buffer).length===0&&buffer.resizable!==true&&Reflect.ownKeys(x).length===length,'plain nonshared typed data');
   check(Array.prototype.every.call(x,Number.isFinite),'typed data nonfinite');
   const T=Object.getPrototypeOf(x)===Float32Array.prototype?Float32Array:Object.getPrototypeOf(x)===Float64Array.prototype?Float64Array:Uint32Array;
   out=new T(x);memo.set(x,out);
  }else if(Array.isArray(x)){
   check(Object.getPrototypeOf(x)===Array.prototype&&x.length<=100000&&Reflect.ownKeys(x).length===x.length+1,'dense own array');
   const d=Object.getOwnPropertyDescriptors(x);out=[];memo.set(x,out);
   for(let i=0;i<x.length;i++){check(d[i]?.enumerable&&own(d[i],'value'),'array accessor/hole');out.push(clone(d[i].value));}
   Object.freeze(out);
  }else{
   check(plain(x),'plain frame object');const ds=Object.getOwnPropertyDescriptors(x),keys=Reflect.ownKeys(x);
   check(keys.length<=64&&keys.every(k=>typeof k==='string'&&k!=='__proto__'&&ds[k].enumerable&&own(ds[k],'value')),'unknown/accessor frame data');
   out=Object.create(null);memo.set(x,out);for(const k of keys)out[k]=clone(ds[k].value);
   Object.freeze(out);
  }
  path.delete(x);return out;
 }
 return {frame:clone(root),copied};
}
const frameFields=['objects','camera','sun','environment','lights','time','shadowTarget','shadowRadius'];
const envFields=['skyTop','skyHorizon','fogColor','fogDensity','ambient','exposure','toneMap','bloom','reconstructionDetail','rasterLightingMode','rasterSkyMode','rasterFogMode','rasterPointMode','atmosphere','volumetricFog','vacuum','clouds','volumetricClouds','caustics','rasterAO','rasterPlanarOverscan','rasterWaterShadows','rasterRefractionProjection','rasterWaterBedApprox'];
const inert=['atmosphere','vacuum','clouds','volumetricClouds','caustics','rasterAO','rasterPlanarOverscan','rasterWaterShadows','rasterRefractionProjection','rasterWaterBedApprox'];
const matIds=new Set([0,6,14,16]); // initial dry proof subset, never arbitrary PBR
const matKinds=new Set(['default','steel','wet-rock','masonry']);
function bloomDescriptor(e){
 const b=e.bloom;
 if(b===undefined||b===null||b===false||b===0)return null;
 exact(b,['kernel','intensity','threshold','radius']);
 if(b.intensity===0)return null;
 exact(b,['kernel','intensity','threshold','radius'],['kernel','intensity','threshold','radius']);
 check(b.kernel==='gaussian'&&finite(b.intensity,0,1)&&finite(b.threshold,.1,8)&&finite(b.radius,.25,3),'only explicit C64 Gaussian descriptor; no legacy positive bloom');
 return Math.fround(b.intensity)>0?b:null;
}
function validateOwnedFrame(f){
 exact(f,frameFields,['objects','camera','sun','environment','lights','time']);
 check(finite(f.time,0,1e9),'finite scene time');const c=f.camera;
 exact(c,['eye','target','fov','near','far','medium'],['eye','target','fov']);
 check(vec(c.eye,-1e4,1e4)&&vec(c.target,-1e4,1e4)&&Math.hypot(...Array.from(c.eye,(v,i)=>v-c.target[i]))>1e-5&&finite(c.fov,1,175)&&(c.medium===undefined||c.medium==='air'),'ordinary pinhole air camera');
 check(c.near===undefined||finite(c.near,1e-5,1e4),'near');check(c.far===undefined||finite(c.far,c.near??1e-5,1e5),'far');
 exact(f.sun,['direction','color','intensity','angularRadius'],['direction','color','intensity']);
 check(dir(f.sun.direction)&&vec(f.sun.color,0,1)&&finite(f.sun.intensity,0,100)&&(f.sun.angularRadius===undefined||finite(f.sun.angularRadius,0,.6)),'finite authored solar source');
 const e=f.environment;exact(e,envFields,['skyTop','skyHorizon','fogColor','fogDensity','ambient','volumetricFog']);
 check(vec(e.skyTop,0,1)&&vec(e.skyHorizon,0,1)&&vec(e.fogColor,0,1)&&e.fogDensity===0&&finite(e.ambient,0,1)&&(e.exposure===undefined||finite(e.exposure,.1,100))&&(e.reconstructionDetail??0)===0&&inert.every(k=>off(e[k])),'explicit legacy fogDensity:0, no overlapping media/optics/reconstruction');
 if(e.toneMap!==undefined){exact(e.toneMap,['shadows','highlights']);check(['shadows','highlights'].every(k=>e.toneMap[k]===undefined||finite(e.toneMap[k],0,1)),'finite tone controls');}
 for(const k of ['rasterLightingMode','rasterSkyMode','rasterFogMode','rasterPointMode'])check(e[k]===undefined||['legacy','physical-approx'].includes(e[k]),'raster mode');
 const gaussian=bloomDescriptor(e);
 check(Array.isArray(f.lights)&&f.lights.length>=1&&f.lights.length<=16&&
  (f.lights.length>8||f.lights.some(l=>l&&['direction','innerAngle','outerAngle'].some(k=>own(l,k)))),'explicit extended local-light carriers required');
 check(Array.isArray(f.objects)&&f.objects.length>0&&f.objects.length<=12000,'bounded authored objects');
 let triangles=0;
 for(const o of f.objects){
  exact(o,['id','groupId','category','part','mesh','material','position','rotation','scale','castShadow','visible']);
  check(o.visible===undefined||typeof o.visible==='boolean','visibility');if(o.visible===false)continue;
  check(o.castShadow!==false,'non-shadow casting opaque mesh excluded until visibility certified');
  const m=o.material;exact(m,['kind','materialName','color','roughness','metallic','emissive','grain','opacity','clearcoat','clearcoatRoughness','energySubstrate'],['color']);
  const kind=m.kind??m.materialName??'default';check(matKinds.has(kind)&&vec(m.color,0,1),'initial dry matte/steel/masonry/wet-rock only; no emissive/glass/leaf/phase materials');
  check((m.emissive??0)===0&&(m.opacity??1)===1&&(m.clearcoat??0)===0&&(m.energySubstrate===undefined||m.energySubstrate==='legacy')&&['roughness','metallic','grain'].every(k=>m[k]===undefined||finite(m[k],0,1)),'strict opaque ABI8 material');
  check((o.position===undefined||vec(o.position,-1e4,1e4))&&(o.rotation===undefined||vec(o.rotation,-1e4,1e4)),'finite transforms');
  const scale=o.scale??[1,1,1];check(typeof scale==='number'?finite(Math.abs(scale),1e-8,1e4):vec(scale,-1e4,1e4)&&Array.from(scale).every(v=>Math.abs(v)>=1e-8),'nonsingular transform');
  const mesh=o.mesh;exact(mesh,['positions','normals','indices','surfacePhase','growth'],['positions','normals','indices']);
  check(mesh.positions instanceof Float32Array&&mesh.normals instanceof Float32Array&&mesh.indices instanceof Uint32Array&&mesh.positions.length>=9&&mesh.positions.length%3===0&&mesh.positions.length===mesh.normals.length&&mesh.indices.length>=3&&mesh.indices.length%3===0&&mesh.indices.every(i=>i<mesh.positions.length/3),'finite indexed mesh');
  for(const a of ['surfacePhase','growth'])if(mesh[a]!=null)check(mesh[a] instanceof Float32Array&&mesh[a].length===mesh.positions.length/3,'owned optional phase attribute');
  triangles+=mesh.indices.length/3;check(triangles<=FINITE_DRY_MAX_TRIANGLES,'initial triangle cap');
 }
 check(triangles>0,'nonempty dry geometry');
 return {gaussian,triangles};
}
/** Captured at setFrame invocation before queue/status/await. Only immutable
 * primitive ticket metadata escapes. Direct renderer callers omit film;
 * authored module route requires explicit own metadata and R compat-balanced. */
export function createFiniteDryTicket(frame,options){
 const request=finiteDryRequest(frame);if(!request)return null;
 exact(options,['mode','traversalDetail','diagnostics','previewOptics','guided','inspection','reflection','transmission','film'],['mode']);
 check(['R','P'].includes(options.mode)&&!options.diagnostics&&!options.previewOptics&&!options.guided&&!options.inspection&&!options.reflection&&!options.transmission,'ordinary dry full-frame only');
 if(options.mode==='R')check(options.traversalDetail==='directional-xz-ropes','initial native scope is compat-balanced directional, not fast/safe');
 if(options.film!==undefined)check(data(options.film,'hasVolumetricFog')===true&&data(options.film,'hasLocalLights')===true,'film must advertise own hasVolumetricFog and hasLocalLights');
 const {frame:f,copied}=snapshotFrame(frame),domain=validateOwnedFrame(f);
 const medium=finiteDryRequest(f);
 const cfg=Object.fromEntries(volumeKeys.slice(2).map(k=>[k,medium[k]]));
 const normalized=normalizeExtendedLights(f.lights);
 const finiteConfig=finiteFogConfig(cfg,[Array.from(f.camera.eye),...normalized.map(l=>Array.from(l.position))]);
 const route='finite-volume+extended'+(domain.gaussian?'+gaussian':'');
 const t=Object.freeze({route,profile:FINITE_DRY_PROFILE,mode:options.mode,gaussian:!!domain.gaussian,ext:true,volume:true,
  triangleBudget:domain.triangles,localLights:normalized.length,copiedBytes:copied,traversalDetail:options.mode==='R'?'directional-xz-ropes':null,
  preview:options.mode==='P'?'finite-volume-unavailable; direct punctual cones approximate/no local shadows'+(domain.gaussian?'; Gaussian legacy approximation':''):'physical finite single scatter R'});
 TICKET.set(t,{frame:f,cfg,medium:finiteConfig,normalized,gaussian:domain.gaussian});return t;
}
const srgb=x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const bytes=v=>v instanceof ArrayBuffer?new Uint8Array(v):new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
export function equalBytes(a,b){if(!a||!b||a.byteLength!==b.byteLength)return false;const x=bytes(a),y=bytes(b);return x.every((v,i)=>v===y[i]);}
function validateScene(scene){
 check(scene&&scene.triangleCount>=1&&scene.triangleCount<=FINITE_DRY_MAX_TRIANGLES&&Number.isInteger(scene.triangleCount)&&Number.isInteger(scene.nodeCount)&&scene.nodeCount>=1&&Number.isInteger(scene.materialCount)&&scene.materialCount>=1&&(scene.materialFloatStride??8)===8&&scene.materialModel===undefined,'actual packed scene domain');
 check(scene.triangles instanceof Float32Array&&scene.triangles.length===scene.triangleCount*24&&scene.triangles.every(Number.isFinite)&&scene.materials instanceof Float32Array&&scene.materials.length===scene.materialCount*8&&scene.materials.every(Number.isFinite)&&scene.nodes instanceof ArrayBuffer&&scene.nodes.byteLength===scene.nodeCount*32,'packed scene shape/finite');
 for(let i=0;i<scene.materials.length;i+=8)check(matIds.has(scene.materials[i+7])&&scene.materials[i+5]===0,'actual packed opaque nonemissive kind');
 for(let i=0;i<scene.triangles.length;i+=24)check(Number.isInteger(scene.triangles[i+3])&&scene.triangles[i+3]>=0&&scene.triangles[i+3]<scene.materialCount&&scene.triangles[i+7]===0&&scene.triangles[i+11]===0,'actual triangle slots');
 const f=new Float32Array(scene.nodes),u=new Uint32Array(scene.nodes);
 for(let i=0;i<scene.nodeCount;i++){
  const j=i*8,l=u[j+3],n=u[j+7];
  check([0,1,2].every(k=>Number.isFinite(f[j+k])&&Number.isFinite(f[j+k+4])&&f[j+k]<=f[j+k+4])&&(n?l+n<=scene.triangleCount:l>i&&l+1<scene.nodeCount),'actual BVH bounds/children');
 }
 return [Array.from(f.subarray(0,3)),Array.from(f.subarray(4,7))];
}
function limitValue(l,k,fallback){const x=l?.[k];return x===undefined?fallback:x;}
/** Proposed private preparation from trusted refactored prefix packer. The
 * packBaseFrame dependency is NOT the current public packGpuParams (which
 * rejects the volume). It receives the validated owned frame and normalized
 * route, never a hidden frame with volume silently stripped. */
export function prepareFiniteDryTicket(ticket,width,height,limits,packBaseFrame){
 const t=TICKET.get(ticket);check(t&&ticket.mode==='R','owned R ticket required');
 check(Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&Math.max(width,height)<=Math.min(4096,limitValue(limits,'maxTextureDimension2D',4096))&&Math.max(width,height)<=8*limitValue(limits,'maxComputeWorkgroupsPerDimension',65535),'dispatch/dimensions');
 check(limitValue(limits,'maxStorageBuffersPerShaderStage',8)>=7&&limitValue(limits,'maxUniformBuffersPerShaderStage',12)>=2&&limitValue(limits,'maxUniformBufferBindingSize',65536)>=816&&limitValue(limits,'maxBindingsPerBindGroup',1000)>=9&&limitValue(limits,'maxComputeWorkgroupSizeX',256)>=8&&limitValue(limits,'maxComputeWorkgroupSizeY',256)>=8&&limitValue(limits,'maxComputeInvocationsPerWorkgroup',256)>=64,'trace binding limits');
 const scene=buildGpuScene(t.frame,{maxTriangles:FINITE_DRY_MAX_TRIANGLES});
 const bounds=validateScene(scene);assertExtendedPackedScene(scene);
 const medium=finiteFogConfig(t.cfg,[Array.from(t.frame.camera.eye),...bounds,...t.normalized.map(l=>Array.from(l.position))]);
 const prefix=packBaseFrame(t.frame,width,height,scene.nodeCount,t.normalized);
 check(prefix?.f32 instanceof Float32Array&&prefix.f32.byteLength===448&&prefix.postF32 instanceof Float32Array&&prefix.postF32.byteLength===16&&!prefix.atmosphereF32&&!prefix.lightingF32,'trusted legacy prefix-only packer');
 const pu=new Uint32Array(prefix.f32.buffer,prefix.f32.byteOffset,prefix.f32.length);
 const a=prefix.f32;
 check(pu[36]===width&&pu[37]===height&&pu[38]===0&&pu[39]===scene.nodeCount&&pu[44]===Math.min(t.normalized.length,8)&&[3,11,23,27,31,35,45,46,47,71,87,95,103,111].every(i=>a[i]===0),'legacy frame/header/medium marker lanes');
 check(Array.from(a).every((x,i)=>(i>=36&&i<40)||i===44||Number.isFinite(x))&&finite(a[41],Math.fround(.1),100),'finite legacy frame prefix');
 // Keep C53 packed camera/axis/frustum/sun guards; validate actual prefix,
 // not a scratch copy hiding the local count or active Gaussian intent.
 const axes=[4,8,12,16].map(k=>Array.from(a.subarray(k,k+3))),dot=(x,y)=>x.reduce((ss,v,i)=>ss+v*y[i],0),vf=a[15];
 check(axes.every(x=>Math.abs(dot(x,x)-1)<2e-5)&&Math.abs(dot(axes[0],axes[1]))<2e-5&&Math.abs(dot(axes[0],axes[2]))<2e-5&&Math.abs(dot(axes[1],axes[2]))<2e-5,'packed orthonormal camera and solar direction');
 check(finite(vf,Math.fround(Math.tan(Math.PI/360)),Math.fround(Math.tan(175*Math.PI/360)))&&Math.abs(a[7]-vf*width/height)<=Math.max(1e-8,2e-6*vf*width/height)&&
  [0,1,2].every(i=>a[i]===Math.fround(t.frame.camera.eye[i]))&&
  finite(a[19],0,220)&&a[19]===Math.fround(t.frame.sun.intensity*2.2)&&
  [20,24,28,32].every(k=>Array.from(a.subarray(k,k+3)).every(x=>finite(x,0,1)))&&
  (a[79]===-1||finite(a[79],0,Math.fround(Math.tan(.6)))),'actual camera/sun/frustum and color lanes');
 for(let i=0;i<Math.min(t.normalized.length,8);i++){
  const l=t.normalized[i],b=48+i*8,expected=[...l.position,l.intensity,...l.color.map(srgb)].map(Math.fround);
  check(expected.every((x,j)=>Object.is(a[b+j],x)),'actual prefix local source bytes');
 }
 check(prefix.postF32.every(Number.isFinite)&&prefix.postF32[0]===Math.fround(t.gaussian?.intensity??0),'actual post intent');
 if(t.gaussian)check(prefix.postF32[1]===Math.fround(t.gaussian.threshold)&&prefix.postF32[2]===Math.fround(t.gaussian.radius),'exact Gaussian post controls');
 const f32=new Float32Array(128);bytes(f32).set(bytes(prefix.f32));
 f32.set([...medium.min,medium.density,...medium.max,medium.heightFalloff,...medium.albedo,medium.anisotropy,medium.baseHeight,medium.steps,0,1],112);
 const lighting=packNormalizedExtendedLights(t.normalized),dense=t.gaussian?packDenseBloom(t.gaussian,width,height,prefix.f32[41],limits):null;
 if(dense)check(dense.f32?.byteLength===272&&dense.bufferBytes===width*height*16&&dense.extraBytes===width*height*32+272,'Gaussian buffers');
 const ropes=buildBvhDirectionalEscapes(scene.nodes,scene.nodeCount);
 check(ropes instanceof Uint32Array&&ropes.length===scene.nodeCount*4,'directional links ABI');
 const compactBytes=Math.min(width,16)*Math.min(height,9)*16,storage=Math.min(limitValue(limits,'maxBufferSize',1e9),limitValue(limits,'maxStorageBufferBindingSize',1e9));
 check([scene.triangles.byteLength,scene.nodes.byteLength,scene.materials.byteLength,ropes.byteLength,width*height*16+compactBytes,dense?.bufferBytes??0].every(n=>n<=storage),'actual allocation limits including compact and directional links');
 const params={f32,u32:new Uint32Array(f32.buffer),postF32:prefix.postF32,lightingF32:lighting};
 const probes=probePackedScene(scene,params,width,height);
 check(probes.indices?.length===compactBytes/16&&probes.hits?.length===probes.indices.length,'actual compact probe plan');
 const p=Object.freeze({route:ticket.route,width,height,paramsBytes:512,lightingBytes:816,coefficientBytes:dense?272:0,compactBytes,sceneTriangles:scene.triangleCount,extraFrameStorageBytes:64+816+(dense?.extraBytes??0)});
 PACKED.set(p,{frame:t.frame,scene,params,ropes,probes,dense});
 return p;
}
// Internal renderer-only ownership handoff; callers cannot access a host's
// private ticket. Offline diagnostic callers receive their own freshly built
// data, never the active renderer's resources.
export function consumeFiniteDryPrepared(p){
 const d=PACKED.get(p);check(d,'owned pack required');PACKED.delete(p);return d;
}
export function finiteDryPreview(frame,context={}){
 const ticket=createFiniteDryTicket(frame,{mode:'P',...context});
 if(!ticket)return null;
 const t=TICKET.get(ticket);
 // P is synchronous and never uses a volume shader. Preserve authored mesh
 // identity for existing raster caches; validation/normalized light snapshot
 // is complete before any GL operation. R always uses privately owned geometry.
 return {frame,lights:t.normalized,label:ticket.preview};
}
export function finiteDryAdvertised(film){
 const d=film&&Object.getOwnPropertyDescriptor(film,'hasVolumetricFog');
 return !!d&&own(d,'value')&&d.value===true;
}
export function assertFiniteDryFilmFrame(film,frame,context={}){
 if(finiteDryRequest(frame)){
  check(finiteDryAdvertised(film)&&data(film,'hasLocalLights')===true,'module must advertise hasVolumetricFog and hasLocalLights');
  check(!context.diagnostics&&!context.previewOptics&&!context.guided&&!context.inspection,'ordinary finite dry module only');
 }
 return frame;
}
export function denyFiniteDryOffline(frame){
 check(!finiteDryRequest(frame),'finite dry volume requires ordinary per-frame WebGPU host; offline/animation unsupported');
 return frame;
}
