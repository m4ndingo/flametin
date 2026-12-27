/** Optional screen-space ambient visibility for the raster preview.
 * Radius uses scene/world units. This approximates nearby indirect visibility
 * from the actual opaque depth, not GI and not a darkening/exposure control.
 * No object/material exceptions. Off by default; physical R is unchanged. */
export function rasterAoUniforms(environment={}){
 const ao=environment.rasterAO;
 if(!ao||ao.enabled===false||environment.vacuum)return {radius:0,strength:0};
 if(typeof ao!=='object'||Array.isArray(ao))throw Error('rasterAO expects an object');
 const number=(v,d,min,max)=>v==null?d:Number.isFinite(v)&&v>=min&&v<=max?v:(()=>{throw RangeError('rasterAO parameter out of range')})();
 return {radius:number(ao.radius,.35,.01,10),strength:number(ao.strength,1,0,1)};
}
