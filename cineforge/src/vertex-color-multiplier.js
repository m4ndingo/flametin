/** Isolated continuous, linear-light RGB multiplier coupon for dry opaque
 * stone/sand. Signed 8-bit DELTAS around identity, not sRGB vertex colors.
 * Explicit whole-frame phase-exclusive route: no optical/PBR/other studies. */
export const VERTEX_COLOR_MULTIPLIER_LIMITS=Object.freeze({taggedObjects:8,taggedVertices:262144});
const MATERIALS=new Set(['sand','sandstone','stone','sedimentary-rock','weathered-limestone','sedimentary-rock-grain']);
const MESH_FIELDS=new Set(['positions','normals','indices']);
const MATERIAL_FIELDS=new Set(['kind','color','roughness','metallic','grain','opacity','emissive']);
const FRAME_FIELDS=new Set(['objects','time','camera','sun','environment','shadowTarget','shadowRadius','lights']);
const CAMERA_FIELDS=new Set(['eye','target','fov','near','far']);
const SUN_FIELDS=new Set(['direction','color','intensity','angularRadius']);
const ENV_FIELDS=new Set(['skyTop','skyHorizon','fogColor','fogDensity','ambient','exposure','rasterLightingMode','rasterSkyMode','rasterFogMode','rasterPointMode','toneMap','clouds']);
const TONE_FIELDS=new Set(['shadows','highlights']);
const CLOUD_FIELDS=new Set(['enabled','coverage','scale','elevation','haze','azimuth','sunDisk']);
const data=(o,k)=>{const d=Object.getOwnPropertyDescriptor(o,k);return !!d&&Object.hasOwn(d,'value');};
const plainObject=o=>!!o&&Object.getPrototypeOf(o)===Object.prototype;
const plainDataObject=o=>plainObject(o)&&Reflect.ownKeys(o).every(k=>typeof k==='string'&&data(o,k));
const only=(o,keys)=>plainDataObject(o)&&Reflect.ownKeys(o).every(k=>keys.has(k));
const plainTuple=(a,length)=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&Reflect.ownKeys(a).length===length+1&&a.length===length&&Array.from({length},(_,i)=>data(a,i)&&Number.isFinite(a[i])).every(Boolean);
const plainRGB=a=>Array.isArray(a)&&Object.getPrototypeOf(a)===Array.prototype&&Reflect.ownKeys(a).length===4&&a.length===3&&[0,1,2].every(i=>data(a,i)&&Number.isFinite(a[i])&&a[i]>=0&&a[i]<=1);
const fail=s=>{throw Error('Vertex RGB multiplier: '+s);};
const object=o=>!!o&&(typeof o==='object'||typeof o==='function');
function strictTyped(a,Ctor){if(!(a instanceof Ctor)||Object.getPrototypeOf(a)!==Ctor.prototype||['length','buffer','byteOffset','byteLength','every'].some(k=>Object.hasOwn(a,k)))return false;const b=a.buffer;return Object.getPrototypeOf(b)===ArrayBuffer.prototype&&Reflect.ownKeys(b).length===0&&!b.resizable;}
const strictFloat32=a=>strictTyped(a,Float32Array);
// Read descriptors before any property value. Getter-bearing authored objects
// or mesh records are invalid, including hidden/uncolored instances.
function objectData(o){
 if(!plainDataObject(o))fail('plain own-data authored scene objects only, no getters or emitter tags');
 const mesh=o.mesh;
 if(mesh!==undefined&&mesh!==null&&!plainDataObject(mesh))fail('plain own-data mesh required, no getters');
 for(const k of ['position','rotation'])if(o[k]!==undefined&&!plainTuple(o[k],3))fail('plain own-data finite '+k+' tuple required');
 if(o.scale!==undefined&&!(typeof o.scale==='number'&&Number.isFinite(o.scale))&&!plainTuple(o.scale,3))fail('plain own-data finite scale required');
}
function phaseOrPalette(o){return (o.mesh&&('surfacePhase' in o.mesh||'growth' in o.mesh))||'facePaletteIndex' in o||'facePalette' in o;}
/** Getter-safe identification before any other route/Rect/frame work. Plain
 * dense original array returned unchanged; never invokes an objects/element
 * accessor, inherited objects property, custom iterator/method/getter. */
export function inspectVertexColorFrameObjects(frame){
 if(!object(frame))return null;
 const d=Object.getOwnPropertyDescriptor(frame,'objects');
 if(!d){if('objects' in frame)fail('own-data frame.objects required');return null;}
 if(!Object.hasOwn(d,'value'))fail('own-data frame.objects required, no getter');
 const objects=d.value;
 if(!Array.isArray(objects))return null;
 if(Object.getPrototypeOf(objects)!==Array.prototype||Reflect.ownKeys(objects).length!==objects.length+1)fail('plain dense own-data frame.objects array required');
 for(let i=0;i<objects.length;i++)if(!data(objects,i))fail('own-data frame.objects elements required, no getter');
 return objects;
}
function dryObject(o){
 objectData(o);
 if(phaseOrPalette(o))fail('surface phase/growth/face palette mutually exclusive');
 const m=o.material,mesh=o.mesh;
 if(!only(m,MATERIAL_FIELDS)||!MATERIALS.has(m.kind)||!plainRGB(m.color))fail('explicit dry opaque sand/stone material only, no extensions/inferred color/unknown fields');
 if(m.opacity!==undefined&&m.opacity!==1||m.metallic!==undefined&&m.metallic!==0||m.emissive!==undefined&&m.emissive!==0)fail('opaque nonmetallic nonemissive materials only');
 for(const k of ['roughness','grain'])if(m[k]!==undefined&&(!Number.isFinite(m[k])||m[k]<0||m[k]>1))fail(k+' outside finite [0,1]');
 if(!only(mesh,MESH_FIELDS)||!strictFloat32(mesh.positions)||!strictFloat32(mesh.normals)||mesh.positions.length===0||mesh.positions.length%3||mesh.positions.length!==mesh.normals.length||!strictTyped(mesh.indices,Uint32Array)||mesh.indices.length===0||mesh.indices.length%3)fail('plain indexed Float32 XYZ mesh and Uint32 triangle indices required');
}
export function quantizeVertexMultiplier(value){
 if(!Number.isFinite(value)||value<0||value>2)fail('input RGB multiplier must be finite in [0,2]');
 return Math.round((value-1)*127)||0;
}
/** Pure signed delta quantizer shared by P and R. Each 24-bit RGB code is an
 * exact numeric f32 integer, NOT a bitcast float. Zero represents exact1. */
function preflightVertexColor(o){
 if(!object(o)||!('vertexColorMultiplier' in o))return null;
 objectData(o);
 if(!data(o,'vertexColorMultiplier')||o.visible===false)fail('own visible vertexColorMultiplier required');
 dryObject(o);
 const a=o.vertexColorMultiplier,vertexCount=o.mesh.positions.length/3;
 if(!strictFloat32(a)||a.length!==vertexCount*3)fail('plain Float32Array with one RGB triple per original vertex required');
 if(vertexCount>VERTEX_COLOR_MULTIPLIER_LIMITS.taggedVertices)fail('tagged vertex allocation cap exceeded');
 return {a,vertexCount};
}
export function validatedVertexColorMultiplier(o){
 const input=preflightVertexColor(o);if(!input)return null;
 const {a,vertexCount}=input;
 // Tagged finite/index guards apply even when every encoded delta will be zero.
 // Do not skip them in a neutral stock-path optimization.
 const mesh=o.mesh;
 for(let i=0;i<mesh.positions.length;i++)if(!Number.isFinite(mesh.positions[i])||!Number.isFinite(mesh.normals[i]))fail('invalid finite source vertex/index data');
 for(let i=0;i<mesh.indices.length;i++)if(mesh.indices[i]>=vertexCount)fail('invalid finite source vertex/index data');
 const signedRGB=new Int8Array(a.length),packedRGB=new Uint32Array(vertexCount);let nonzeroVertexCount=0;
 for(let i=0;i<vertexCount;i++){
  const j=i*3,r=quantizeVertexMultiplier(a[j]),g=quantizeVertexMultiplier(a[j+1]),b=quantizeVertexMultiplier(a[j+2]);
  signedRGB[j]=r;signedRGB[j+1]=g;signedRGB[j+2]=b;packedRGB[i]=(r&255)|((g&255)<<8)|((b&255)<<16);if(packedRGB[i]!==0)nonzeroVertexCount++;
 }
 return {vertexCount,signedRGB,packedRGB,nonzeroVertexCount};
}
/** Explicit whole-frame exclusive route; absence keeps stock behavior intact.
 * Presence with all-one colors still returns a validated Map. */
export function vertexColorMultiplierRoute(frame,{enabled=false}={}){
 const objects=inspectVertexColorFrameObjects(frame);
 if(!Array.isArray(objects))return null;
 if(!objects.some(o=>object(o)&&'vertexColorMultiplier' in o))return null;
 if(enabled!==true)fail('explicit vertexColorExperiment option required');
 if(!only(frame,FRAME_FIELDS)||frame.lights!==undefined&&(!Array.isArray(frame.lights)||Object.getPrototypeOf(frame.lights)!==Array.prototype||Reflect.ownKeys(frame.lights).length!==1||frame.lights.length!==0)||frame.camera!==undefined&&!only(frame.camera,CAMERA_FIELDS)||frame.sun!==undefined&&!only(frame.sun,SUN_FIELDS)||frame.environment!==undefined&&!only(frame.environment,ENV_FIELDS))fail('ordinary dry authored frame only, no area/point/spot lights, optics, inspection or other protected modes');
 for(const [record,keys] of [[frame,['shadowTarget']],[frame.camera,['eye','target']],[frame.sun,['direction','color']],[frame.environment,['skyTop','skyHorizon','fogColor']]])if(record)for(const k of keys)if(record[k]!==undefined&&!plainTuple(record[k],3))fail('plain own-data '+k+' tuple required');
 const env=frame.environment;
 if(env?.toneMap!==undefined&&!only(env.toneMap,TONE_FIELDS)||env?.clouds!==undefined&&!only(env.clouds,CLOUD_FIELDS))fail('ordinary legacy tone map/cloud controls only');
 const tagged=[];let totalVertices=0;
 for(const o of objects){
  if(!object(o))fail('plain authored scene object required');
  objectData(o);
  if(phaseOrPalette(o))fail('phase/growth/face palette mutually exclusive in entire frame');
  if(o.visible===false){if('vertexColorMultiplier' in o)fail('hidden vertex multiplier unsupported');continue;}
  dryObject(o);
  const input=preflightVertexColor(o);
  if(input){
   tagged.push(o);totalVertices+=input.vertexCount;
   if(tagged.length>VERTEX_COLOR_MULTIPLIER_LIMITS.taggedObjects||totalVertices>VERTEX_COLOR_MULTIPLIER_LIMITS.taggedVertices)fail('tagged object/vertex allocation cap exceeded before derived arrays');
  }
 }
 const map=new Map();
 for(const o of tagged)map.set(o,validatedVertexColorMultiplier(o));
 return map;
}

/** Internal shader selection only, AFTER the complete validated Map is built.
 * Encoded zero (including values quantized to zero) is stock identity.
 * No caller-supplied neutral flag; any nonzero tag retains the V2 route. */
export function vertexColorNeedsShader(validatedRoute){
 return !!validatedRoute&&[...validatedRoute.values()].some(p=>p.nonzeroVertexCount!==0);
}
