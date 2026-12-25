// Optional directional cirrus deck. Zero packed elevation means exact legacy sky.
const Z=Object.freeze([0,0,0,0]),OFF=Object.freeze({a:Z,b:Z});
const sane=(x,f,lo,hi)=>Number.isFinite(x)?Math.max(lo,Math.min(hi,x)):f;
export const CLOUD_DEFAULTS=Object.freeze({coverage:.42,scale:1.6,elevation:1,wind:Object.freeze([0,0]),haze:.25,azimuth:15,sunDisk:1});
export function cloudUniforms(environment,time=0){
 const c=environment?.clouds;if(!c||typeof c!=='object'||Array.isArray(c)||c.enabled===false)return OFF;
 const d=CLOUD_DEFAULTS,t=sane(time,0,-1e5,1e5),w=c.wind;
 return {a:[sane(c.coverage,d.coverage,0,1),sane(c.scale,d.scale,.2,10),(c.mode==='storm'?-1:1)*sane(c.elevation,d.elevation,.2,3),sane(c.haze,d.haze,0,1)],
 b:[sane((sane(w?.[0],0,-2,2))*t,0,-4096,4096),sane((sane(w?.[1],0,-2,2))*t,0,-4096,4096),sane(c.azimuth,d.azimuth,-3600,3600)*Math.PI/180,sane(c.sunDisk,d.sunDisk,0,4)]};
}
