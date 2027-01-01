/** Optional authored convenience only. Builds the EXISTING ordinary PointLight
 * cone from a world-space target and explicit half angles in degrees. Does not
 * change renderers, choose extended scene eligibility, add shadows or area light.
 */
import {normalizeExtendedLights} from './extended-lighting.js';
const fail=msg=>{throw new RangeError('spotLightAt: '+msg)};
const fields=['position','target','color','intensity','innerDeg','outerDeg'];
const finite=v=>typeof v==='number'&&Number.isFinite(v)&&Number.isFinite(Math.fround(v));
function ownDescriptor(value,key){const d=Object.getOwnPropertyDescriptor(value,key);if(!d?.enumerable||!Object.hasOwn(d,'value'))fail('own enumerable data fields required');return d.value;}
function snapshotVec(value,name,min,max){
 if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||value.length!==3||Reflect.ownKeys(value).length!==4)fail(name+' must be a plain dense 3-number array');
 const out=[0,1,2].map(i=>ownDescriptor(value,String(i)));if(out.some(v=>!finite(v)||v<min||v>max))fail(name+' must contain finite values within bounds');return out;
}
function aimedUnit(v){const n=Math.hypot(...v);if(!Number.isFinite(n)||n<1e-8)fail('target must differ from source in world and f32 space');return v.map(x=>x/n);}
export function spotLightAt(options){
 if(!options||typeof options!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(options))||Reflect.ownKeys(options).length!==fields.length)fail('exact plain data options position,target,color,intensity,innerDeg,outerDeg required');
 const v=Object.fromEntries(fields.map(k=>[k,ownDescriptor(options,k)]));
 const position=snapshotVec(v.position,'position',-10000,10000),target=snapshotVec(v.target,'target',-10000,10000),color=snapshotVec(v.color,'color',0,1);
 if(!finite(v.intensity)||v.intensity<0||v.intensity>10000)fail('intensity must be in [0,10000]');
 if(!finite(v.innerDeg)||!finite(v.outerDeg)||v.innerDeg<0||v.outerDeg<=v.innerDeg||v.outerDeg>180)fail('explicit half angles in degrees require 0 <= innerDeg < outerDeg <= 180');
 const direction=target.map((x,i)=>x-position[i]);
 if(direction.some(x=>Math.abs(x)>10000))fail('target delta exceeds existing cone vector bounds');
 const unit=aimedUnit(direction),f32Unit=aimedUnit(target.map((x,i)=>Math.fround(x)-Math.fround(position[i])));
 if(Math.hypot(...unit.map((x,i)=>x-f32Unit[i]))>1e-4)fail('target aim is unreliable after f32 world quantization');
 // Keep the raw world delta exactly: the existing cone normalizer owns f32
 // direction/cosine packing and angular collapse checks, including intensity=0.
 const light={position,color,intensity:v.intensity,direction,innerAngle:v.innerDeg*Math.PI/180,outerAngle:v.outerDeg*Math.PI/180};
 normalizeExtendedLights([light]);return light;
}
