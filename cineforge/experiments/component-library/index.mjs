/** Source-only component library, v1. The registry does not import scenes or
 * mutate the catalogue. Explicit adapters bind existing procedural generators.
 * JSON config is allowlisted and bounded; no arbitrary script/module paths. */
import metadata from './registry.json' with {type:'json'};
import {fracturedChunk,snowDrift} from '../../src/geological-solids.js';
import {createBotanicalFruit} from '../../src/botanical-fruit.js';
import {createCeramicVase,createCeramicCup,createCeramicSaucer} from '../../src/ceramic-geometry.js';
import {createOrganicLinenCloth} from '../../src/linen-organic-geometry.js';
import {createSandstoneArch} from '../../src/sandstone-arch.js';
import {withMachiningPhase} from '../../src/machining-phase.js';
import {MATERIAL_KIND} from '../../src/gpu-scene.js';
import {createNeutralStudy} from '../../examples/neutral-element-study.js';

const clone=v=>structuredClone(v);
const deepFreeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){for(const v of Object.values(o))deepFreeze(v);Object.freeze(o);}return o;};
const registry=deepFreeze(metadata);
const byId=new Map(registry.entries.map(e=>[e.id,e]));
const normalMaterial=()=>({color:[.58,.58,.58],roughness:.72,metallic:0,grain:0,kind:'default'});
const plainObject=o=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&[Object.prototype,null].includes(Object.getPrototypeOf(o));
const number=v=>typeof v==='number'&&Number.isFinite(v);
const within=(v,s)=>number(v)&&(s.min===undefined||v>=s.min)&&(s.max===undefined||v<=s.max);
function assertValidValue(k,v,s){
 let valid=false;
 switch(s.type){
  case 'number':valid=within(v,s);break;
  case 'nullable-number':valid=v===null||within(v,s);break;
  case 'integer':valid=Number.isSafeInteger(v)&&within(v,s)&&(s.multipleOf===undefined||v%s.multipleOf===0);break;
  case 'enum':valid=s.values.includes(v);break;
  case 'id':valid=typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}$/.test(v);break;
  case 'boolean':valid=typeof v==='boolean';break;
  case 'vector3':valid=Array.isArray(v)&&v.length===3&&[0,1,2].every(i=>within(v[i],s));break;
  case 'zones2d':valid=Array.isArray(v)&&v.length<=32&&v.every(z=>plainObject(z)&&Object.keys(z).every(key=>['center','radius','fade'].includes(key))&&Array.isArray(z.center)&&z.center.length===2&&[0,1].every(i=>number(z.center[i]))&&number(z.radius)&&z.radius>0&&(z.fade===undefined||number(z.fade)&&z.fade>0));break;
 }
 if(!valid)throw new TypeError(`Invalid ${k} (${s.type})`);
}
function entryOf(id){const e=byId.get(id);if(!e)throw new RangeError('Unknown component: '+id);return e;}
/** Defensive copies preserve registry metadata when clients edit controls. */
export const getComponent=id=>clone(entryOf(id));
export function listComponents({kind=null,family=null,status=null}={}){return clone(registry.entries.filter(e=>(kind===null||e.kind===kind)&&(family===null||e.family===family)&&(status===null||e.status===status)));}
export const componentLibrarySnapshot=()=>clone(registry.snapshot);

// Authorship-only guidance. Unknown device or moving/unverified geometry
// retains an ordinary recommendation; never changes an authored Frame or
// silently downgrades an explicit renderer request.
const shelterFallbacks=Object.freeze({'mineral-translucent':'mineral-microfacet-varied','aged-ceramic':'tactile-glaze','porous-limestone':'weathered-limestone','crystal-membrane':'leaf-thin-parity','moss-cushion':'moss'});
export function recommendShelterMaterial(id,{fixedGeometry=false,ordinaryDry=false,openInterface=false,device='unknown'}={}){
 if(!Object.hasOwn(shelterFallbacks,id))throw new RangeError('Expected shelter material ID');
 const fallback=shelterFallbacks[id];
 const refuse=reason=>({kind:fallback,shelter:false,reason});
 if(fixedGeometry!==true)return refuse('World-space field: moving/deforming or unverified geometry needs an existing material profile');
 if(ordinaryDry!==true)return refuse('Unsupported combined transport or unverified dry ordinary route');
 if(device!=='desktop'&&device!=='software')return refuse('Mobile or unknown device: shelter validation pending');
 if((id==='mineral-translucent'||id==='crystal-membrane')&&openInterface!==true)return refuse('Thin diffuse transmission needs one open interface, not a closed solid');
 return {kind:id,shelter:true,reason:'Fixed dry geometry, compatible authored interface; inspect actual P/R before approval'};
}

export function resolveParameters(id,overrides={}){
 const e=entryOf(id);if(!plainObject(overrides))throw new TypeError('Parameter overrides must be a plain object');
 const result={};for(const k of Object.keys(overrides))if(!Object.hasOwn(e.parameters,k))throw new TypeError(`Unknown ${id} parameter: ${k}`);
 for(const [k,s] of Object.entries(e.parameters)){const v=Object.hasOwn(overrides,k)?overrides[k]:s.default;assertValidValue(k,v,s);result[k]=clone(v);}
 if(id==='brushed-metal'&&Math.hypot(...result.axis)<=1e-8)throw new RangeError('Machining axis must be nonzero');
 if(id.startsWith('ceramic-')){
  const {wall,height,radius,seatHeight}=result;
  if(id!=='ceramic-saucer'&&(wall>radius*.22||wall>height*.16))throw new RangeError('Ceramic wall exceeds model dimensions');
  if(id==='ceramic-saucer'&&seatHeight!==null&&(seatHeight<height*.30||seatHeight>height*.65))throw new RangeError('Ceramic saucer seat exceeds model height');
 }
 return result;
}
function object(id,mesh,material,extra={}){return {id,groupId:id,mesh,material,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,...extra};}
const adapters={
 'fractured-solid':({id,...o})=>({objects:[object(id,fracturedChunk(o),normalMaterial(),{category:'geology'})]}),
 'snow-drift':({id,...o})=>({objects:[object(id,snowDrift(o),normalMaterial(),{category:'geology'})]}),
 'botanical-fruit':({id,...o})=>{const f=createBotanicalFruit(o);return {objects:f.parts.map(p=>object(id+'-'+p.part,p.mesh,normalMaterial(),{...p,groupId:id,category:'fruit'})),supportAt:f.supportAt,envelopeAt:f.envelopeAt,dimensions:f.dimensions,top:f.top,bottom:f.bottom,sectionResolution:f.sectionResolution};},
 'ceramic-vase':o=>({objects:createCeramicVase(o)}),
 'ceramic-cup':o=>({objects:createCeramicCup(o)}),
 'ceramic-saucer':o=>({objects:createCeramicSaucer(o)}),
 'organic-linen':o=>({objects:createOrganicLinenCloth(o)}),
 'natural-sandstone-arch':o=>({objects:createSandstoneArch(o)})
};
/** Scene objects can be directly appended to an engine Frame. Caller may
 * replace material via their own scene authoring path. The default assembly
 * keeps role-specific materials where the generator supplies them. */
export function createGeometryComponent(id,parameters={}){
 const e=entryOf(id);if(e.kind!=='geometry'||!Object.hasOwn(adapters,id))throw new TypeError('Expected geometry component');
 const p=resolveParameters(id,parameters),result=adapters[id](p);
 return {...result,componentId:id,parameters:p,status:e.status};
}
/** Non-phase materials need no mesh; brushed metal returns a mesh sharing
 * geometry arrays, with its own continuous per-vertex phase. Do NOT discard
 * this returned mesh on application. */
export function createMaterialComponent(id,parameters={},mesh=null){
 const e=entryOf(id);if(e.kind!=='material'||!Object.hasOwn(MATERIAL_KIND,id))throw new TypeError('Expected material component');
 const p=resolveParameters(id,parameters),{color,roughness,metallic,grain,...phase}=p;
 const material={kind:id,color,roughness,metallic,grain};
 if(id==='brushed-metal'){
  if(!mesh?.positions||!mesh.indices||!mesh.normals)throw new TypeError('Brushed metal requires a source mesh');
  return {material,mesh:withMachiningPhase(mesh,phase),componentId:id,parameters:p,status:e.status};
 }
 return {material,mesh,componentId:id,parameters:p,status:e.status};
}
/** Same neutral camera, normalization and exposure for the actual generated
 * control and candidate, not an AI image imitation. Use existing native
 * preview/export tools to render these frame descriptors. */
export function geometrySpecimenPair(id,controlParameters={},candidateParameters={}){
 const control=createGeometryComponent(id,controlParameters),candidate=createGeometryComponent(id,candidateParameters);
 const diagnostic=createNeutralStudy({prefix:'library',kinds:[id],getObjects:(_kind,role)=>role==='before'?control.objects:candidate.objects});
 return {films:diagnostic.films,metadata:()=>({controlParameters:control.parameters,candidateParameters:candidate.parameters,diagnostic:diagnostic.diagnosticMetadata()}),status:control.status};
}
/** A material A/B on a caller-provided actual scene frame: no geometry,
 * lighting, camera, tone map, or other objects change, except phase needed
 * for a phase material. Both frames share the same transform and lighting.
 * If the control is a phase material, it must already have the required phase.
 * The user can select the same framed element for different material families. */
export function materialFramePair(id,frame,{objectId,controlParameters=null,candidateParameters={}}={}){
 if(!Array.isArray(frame?.objects)||typeof objectId!=='string')throw new TypeError('Expected actual frame and unique object ID');
 const matches=frame.objects.filter(o=>o.id===objectId);if(matches.length!==1)throw new RangeError('Object ID must identify exactly one mesh');
 const o=matches[0],candidate=createMaterialComponent(id,candidateParameters,o.mesh);
 const makeVariant=opts=>({...frame,objects:frame.objects.map(x=>x===o?{...x,material:opts.material,mesh:opts.mesh??x.mesh}:x)});
 const control=controlParameters===null?frame:makeVariant(createMaterialComponent(id,controlParameters,o.mesh));
 return {control,candidate:makeVariant(candidate),componentId:id,parameters:candidate.parameters,objectId,status:candidate.status};
}
