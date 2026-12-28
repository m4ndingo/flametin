/** Explicit finite-volume route discriminator, separate from the public legacy
 * standalone artistic shaft parser. A tagged OFF record is never an old shaft. */
import {finiteFogConfig} from './finite-medium-config.js';
export const FINITE_DRY_PROFILE='finite-aabb-single-scatter-v1';
export const FINITE_VOLUME_KEYS=Object.freeze(['profile','enabled','min','max','density','heightFalloff','baseHeight','albedo','anisotropy','steps']);
const own=(o,k)=>Object.hasOwn(o??{},k);
const fail=m=>{throw RangeError('Extended lighting/C65 finite dry volume: '+m);};
// Untagged legacy values are the responsibility of the public legacy parser.
// A profile is a separate explicit opt-in, not an implicit migration.
export function finiteTaggedVolume(v){
 if(v===null||typeof v!=='object'||!('profile' in v))return null;
 if(![Object.prototype,null].includes(Object.getPrototypeOf(v)))fail('finite profile requires a plain own-data descriptor');
 const d=Object.getOwnPropertyDescriptors(v),keys=Reflect.ownKeys(v);
 if(!keys.every(k=>typeof k==='string'&&FINITE_VOLUME_KEYS.includes(k)&&d[k].enumerable&&own(d[k],'value'))||!own(d,'profile')||!own(d,'enabled')||d.profile.value!==FINITE_DRY_PROFILE||typeof d.enabled.value!=='boolean')fail('unknown/inherited/accessor finite volume profile or unsupported descriptor');
 if(d.enabled.value===false){
  if(keys.length===2)return {active:false};
  if(keys.length!==FINITE_VOLUME_KEYS.length||!FINITE_VOLUME_KEYS.every(k=>own(d,k)))fail('tagged OFF requires profile/enabled or a complete finite descriptor');
  const cfg=Object.fromEntries(FINITE_VOLUME_KEYS.slice(2).map(k=>[k,d[k].value]));
  finiteFogConfig(cfg);return {active:false};
 }
 if(keys.length!==FINITE_VOLUME_KEYS.length||!FINITE_VOLUME_KEYS.every(k=>own(d,k)))fail('active finite profile requires complete own-data fields');
 return {active:true};
}
