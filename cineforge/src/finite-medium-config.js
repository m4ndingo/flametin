/** Exact C64 bounded finite f32 medium validation, no renderer dependency. */
const fail=m=>{throw RangeError('Extended lighting/C65 finite dry volume: '+m)};
const check=(x,m)=>{if(!x)fail(m)};
const own=(o,k)=>Object.hasOwn(o??{},k);
const finite=(x,a,b)=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b&&Number.isFinite(Math.fround(x));
const ownData=(v,keys)=>{
 check(v&&typeof v==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(v)),'exact own data object');
 const d=Object.getOwnPropertyDescriptors(v);
 check(Reflect.ownKeys(v).length===keys.length&&keys.every(k=>own(d,k)&&d[k].enumerable&&own(d[k],'value')),'unknown/accessor/inherited fields');
 return Object.fromEntries(keys.map(k=>[k,d[k].value]));
};
const vec=(v,a,b)=>{
 check(Array.isArray(v)&&Object.getPrototypeOf(v)===Array.prototype&&Reflect.ownKeys(v).length===4&&v.length===3,'own dense vector');
 const d=Object.getOwnPropertyDescriptors(v);
 check([0,1,2].every(i=>d[i]?.enumerable&&own(d[i],'value')&&finite(d[i].value,a,b)),'finite own vector lanes');
 return [d[0].value,d[1].value,d[2].value];
};
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const point=(o,d,t)=>o.map((x,i)=>x+d[i]*t);
const phi=x=>x===0?1:-Math.expm1(-x)/x;
/** Validate a prospective finite medium in packed f32. No author route here.
 * Extra scene points must include camera, root bounds, every local emitter.
 * Conservative C53 separation gate, not a universal f32 accuracy guarantee. */
export function finiteFogConfig(input,scenePoints=[]){
 const f=ownData(input,['min','max','density','heightFalloff','baseHeight','albedo','anisotropy','steps']);
 const m={min:vec(f.min,-1e4,1e4).map(Math.fround),max:vec(f.max,-1e4,1e4).map(Math.fround),
   albedo:vec(f.albedo,0,1).map(Math.fround)};
 check(finite(f.density,1e-6,10)&&finite(f.heightFalloff,0,5)&&finite(f.baseHeight,-1e4,1e4)&&finite(f.anisotropy,-.9,.9)&&Number.isInteger(f.steps)&&finite(f.steps,1,8),'bounded density/height/phase/steps');
 for(const k of ['density','heightFalloff','baseHeight','anisotropy','steps'])m[k]=Math.fround(f[k]);
 const delta=m.max.map((x,i)=>x-m.min[i]),diag=Math.hypot(...delta);
 const margin=32*2**-23;
 check(delta.every((x,i)=>x>=.00099999&&x>=margin*Math.max(Math.abs(m.min[i]),Math.abs(m.max[i])))&&diag<=1000.0001&&m.density*diag<=80.0001&&m.heightFalloff*Math.max(0,m.max[1]-m.baseHeight)<=70.0001,'packed bounds/optical depth/height burden');
 check(Array.isArray(scenePoints)&&Object.getPrototypeOf(scenePoints)===Array.prototype&&scenePoints.length<=20&&Reflect.ownKeys(scenePoints).length===scenePoints.length+1,'bounded own scene points');
 const pd=Object.getOwnPropertyDescriptors(scenePoints);
 check(Array.from({length:scenePoints.length},(_,i)=>pd[i]).every(d=>d?.enumerable&&own(d,'value')),'own scene point entries');
 for(let j=0;j<scenePoints.length;j++){const p=pd[j].value;
  const q=vec(p,-1e4,1e4).map(Math.fround),span=Math.hypot(...q.map((x,i)=>Math.max(Math.abs(x-m.min[i]),Math.abs(x-m.max[i]))));
  check(Math.min(...delta)>=margin*span,'C53 thin/far precision exclusion incl local emitter');
 }
 return m;
}
