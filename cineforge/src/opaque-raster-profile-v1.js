/** C87 experimental source-only specialization for the literal ModelKit
 * generic dry opaque material subset. Not a hostile-JS sandbox or native
 * parity claim. Never selected by default; refuse all out-of-domain frames. */
export const GENERIC_OPAQUE_PROFILE='modelkit-generic-opaque-v1';
const KNOWN_BASE_FRAGMENT_BYTES=80335;
const KNOWN_BASE_FRAGMENT_FNV=0xe8d33732; // accidental edit guard; SHA256 pinned by proof
const sameType=(o,p)=>o!==null&&typeof o==='object'&&Object.getPrototypeOf(o)===p;
const descriptor=(o,k)=>Object.getOwnPropertyDescriptor(o,k);
const own=(o,k)=>Object.hasOwn(o,k);
const fail=m=>{throw RangeError('Generic opaque raster profile: '+m);};
const assert=(x,m)=>{if(!x)fail(m);};
const standardObjectKeys=new Set(['constructor','__defineGetter__','__defineSetter__','hasOwnProperty','__lookupGetter__','__lookupSetter__','isPrototypeOf','propertyIsEnumerable','toString','valueOf','__proto__','toLocaleString']);
function record(o,allowed,required=[],label='record'){
 assert(sameType(o,Object.prototype)&&Reflect.ownKeys(Object.prototype).every(k=>standardObjectKeys.has(k)),label+' must be own plain data');
 const ds=Object.getOwnPropertyDescriptors(o);
 assert(Reflect.ownKeys(o).every(k=>typeof k==='string'&&allowed.includes(k)&&ds[k].enumerable&&own(ds[k],'value'))&&required.every(k=>own(ds,k)),label+' has unsupported or accessor data');
 return o;
}
function array(a,lo,hi,label){
 assert(sameType(a,Array.prototype)&&Array.isArray(a)&&a.length>=lo&&a.length<=hi&&Reflect.ownKeys(a).length===a.length+1,label+' must be dense own array');
 for(let i=0;i<a.length;i++){const d=descriptor(a,String(i));assert(d?.enumerable&&own(d,'value'),label+' accessor or hole');}
 return a;
}
const finite=(x,lo=-Infinity,hi=Infinity)=>typeof x==='number'&&Number.isFinite(x)&&x>=lo&&x<=hi&&Number.isFinite(Math.fround(x));
const vec=(v,lo=-1e4,hi=1e4,label='vector')=>array(v,3,3,label).every(x=>finite(x,lo,hi));
const color=v=>vec(v,0,1,'RGB');
const maybe=(o,k,fn)=>!own(o,k)||fn(o[k]);
function typed(a,T){return sameType(a,T.prototype)&&!['length','buffer','byteLength','byteOffset','subarray','slice','map'].some(k=>own(a,k))&&!own(a,Symbol.iterator);}
const commonEnv=['skyTop','skyHorizon','fogColor','fogDensity','ambient','exposure','rasterLightingMode','rasterSkyMode','rasterFogMode','rasterPointMode'];
const kinds=new Set([undefined,'default','steel']);
const optionsFields=['quality','mesh','aspect','signal','onStatus','yieldToMain','maxWaitMs'];
export function assertGenericOpaqueFrame(f,opts={}){
 // Existing ordinary paths continue to validate their actual features; this
 // *additional* contract refuses any special route before reading getters or GL.
 record(opts,optionsFields,[],'options');
 record(f,['time','objects','camera','sun','environment','lights','shadowTarget','shadowRadius'],['objects','camera','sun','environment','lights'],'frame');
 const c=record(f.camera,['eye','target','fov','near','far'],['eye','target','fov'],'camera');
 assert(vec(c.eye)&&vec(c.target)&&Math.hypot(...c.eye.map((v,i)=>v-c.target[i]))>1e-8&&finite(c.fov,1,175)&&maybe(c,'near',v=>finite(v,1e-5,1e4))&&maybe(c,'far',v=>finite(v,c.near??1e-5,1e5)),'ordinary finite pinhole camera required');
 const sun=record(f.sun,['direction','color','intensity','angularRadius'],['direction','color','intensity'],'sun');
 assert(vec(sun.direction)&&Math.hypot(...sun.direction)>1e-8&&color(sun.color)&&finite(sun.intensity,0,100)&&maybe(sun,'angularRadius',v=>finite(v,0,.6)),'finite ordinary directional sun');
 const e=record(f.environment,commonEnv,['skyTop','skyHorizon','fogColor','fogDensity','ambient'],'environment');
 assert(color(e.skyTop)&&color(e.skyHorizon)&&color(e.fogColor)&&finite(e.fogDensity,0,1)&&finite(e.ambient,0,1)&&maybe(e,'exposure',v=>finite(v,.1,100)), 'ordinary finite environment');
 for(const k of commonEnv.slice(6))assert(maybe(e,k,v=>['legacy','physical-approx'].includes(v)),'ordinary raster mode');
 assert(maybe(f,'time',v=>finite(v,0,1e9))&&maybe(f,'shadowTarget',v=>vec(v))&&maybe(f,'shadowRadius',v=>finite(v,.0001,1e4)),'finite frame metadata');
 for(const l of array(f.lights,0,8,'ordinary local lights')){
  record(l,['position','color','intensity'],['position','color','intensity'],'ordinary point light');
  assert(vec(l.position)&&color(l.color)&&finite(l.intensity,0,100),'finite point light');
 }
 for(const o of array(f.objects,1,256,'objects')){
  record(o,['id','mesh','material','position','rotation','scale','castShadow','groupId','visible'],['mesh','material'],'object');
  assert(maybe(o,'visible',v=>typeof v==='boolean')&&maybe(o,'castShadow',v=>typeof v==='boolean')&&maybe(o,'id',v=>typeof v==='string')&&maybe(o,'groupId',v=>typeof v==='string'),'ordinary object metadata');
  const m=record(o.material,['kind','color','roughness','metallic','grain','emissive','opacity'],['color'],'material');
  assert(kinds.has(m.kind)&&color(m.color)&&maybe(m,'opacity',v=>v===1)&&['roughness','metallic','grain','emissive'].every(k=>maybe(m,k,v=>finite(v,0,1))),'only generic default/steel fully opaque material; no other kind/feature');
  assert(maybe(o,'position',v=>vec(v))&&maybe(o,'rotation',v=>vec(v))&&maybe(o,'scale',v=>typeof v==='number'?finite(Math.abs(v),1e-8,1e4):vec(v)&&v.every(x=>Math.abs(x)>1e-8)),'finite ordinary transforms');
  const mesh=record(o.mesh,['positions','normals','indices'],['positions','normals','indices'],'mesh');
  // No new geometry copying, per-vertex scan, normal generation or
  // quality changes. Existing renderer owns actual mesh validation/upload.
  assert(typed(mesh.positions,Float32Array)&&typed(mesh.normals,Float32Array)&&typed(mesh.indices,Uint32Array)&&mesh.positions.length>=9&&mesh.positions.length===mesh.normals.length&&mesh.positions.length%3===0&&mesh.indices.length>=3&&mesh.indices.length%3===0,'ordinary typed indexed geometry');
 }
 return true;
}
const materialStart='  if(uMaterialKind==49){';
const materialEnd='  }else if(uGrain>0.&&uMaterialKind!=47&&uMaterialKind!=48){';
const generic='  if(uGrain>0.&&uMaterialKind!=47&&uMaterialKind!=48){';
const waterStart='  if(uMaterialKind==43&&viewUnderwater){';
const waterEnd='  vec3 finalCol=mix(col,air,fog);';
function fnv(s){let h=0x811c9dc5;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h;}
function once(s,t){const i=s.indexOf(t);assert(i>=0&&i===s.lastIndexOf(t),'shader anchor changed');return i;}
/** Literal two-range excision, not a GLSL optimizer. Original uniforms,
 * helpers and all surviving arithmetic are byte-identical. No stripping
 * based on guesses about later scene geometry. Known shader pin is a
 * conservative experimental refusal on any source change. */
export function genericOpaqueFragment(src){
 assert(typeof src==='string'&&src.length===KNOWN_BASE_FRAGMENT_BYTES&&fnv(src)===KNOWN_BASE_FRAGMENT_FNV,'unknown base fragment; use full renderer');
 const a=once(src,materialStart),b=once(src,materialEnd),c=once(src,waterStart),d=once(src,waterEnd);
 assert(a<b&&b<c&&c<d,'invalid shader range order');
 const reduced=src.slice(0,a)+generic+src.slice(b+materialEnd.length,c)+src.slice(d);
 assert(reduced.length===38849,'unexpected specialized fragment length');
 return reduced;
}
