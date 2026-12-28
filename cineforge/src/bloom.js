/** Optional opt-in HDR optical bloom controls. Zero retains exact legacy grade. */
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
export function bloomUniforms(environment={}){
 const raw=environment?.bloom;
 if(raw===undefined||raw===null||raw===false||raw===0)return {intensity:0,threshold:1.05,radius:1};
 if(typeof raw==='number'){
  if(!Number.isFinite(raw)||raw<0)throw Error('bloom intensity must be a finite nonnegative number');
  return {intensity:clamp(raw,0,1),threshold:1.05,radius:1};
 }
 if(typeof raw!=='object'||Array.isArray(raw))throw Error('bloom requires a number or object');
 if(raw.kernel!==undefined&&!['legacy','gaussian'].includes(raw.kernel))throw Error('bloom kernel must be legacy or gaussian');
 const intensity=raw.intensity===undefined?0.22:raw.intensity;
 const threshold=raw.threshold===undefined?1.05:raw.threshold;
 const radius=raw.radius===undefined?1.0:raw.radius;
 if(![intensity,threshold,radius].every(Number.isFinite)||intensity<0||threshold<0.1||radius<=0)throw Error('invalid bloom options');
 return {intensity:clamp(intensity,0,1),threshold:clamp(threshold,0.1,8),radius:clamp(radius,0.25,3)};
}
