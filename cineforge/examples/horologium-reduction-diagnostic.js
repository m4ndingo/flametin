import {film as current} from './research-horologium-macro-camera.js';
import {film as refined} from './research-horologium-reduction.js';
const matte={kind:'default',color:[.47,.47,.47],roughness:1,metallic:0,grain:0};
const isolate=(f,id)=>({...f,id,description:'Neutral: lower reduction and A wheel mesh with fixed camera, light and matte gray material; all other parts hidden to inspect contact and clearance.',frame:t=>{
 const q=f.frame(t);return {...q,objects:q.objects.filter(o=>o.id==='h-gear-a'||o.id==='h-gear-axle-a'||o.groupId==='h-gear-reduction').map(o=>({...o,material:matte})),camera:{eye:[-2.6,2.4,3.8],target:[-1.95,.36,.25],fov:42,near:.025,far:30},shadowTarget:[-1.95,.36,.25],shadowRadius:2.4,sun:{direction:[-.65,.85,.55],color:[1,1,1],intensity:2,angularRadius:.15},environment:{skyTop:[.35,.35,.35],skyHorizon:[.46,.46,.46],fogColor:[.4,.4,.4],fogDensity:0,ambient:.65,exposure:1,rasterLightingMode:'physical-approx'},lights:[]};
}});
export const films=[isolate(current,'horologium-reduction-neutral-before'),isolate(refined,'horologium-reduction-neutral-after')];export const film=films[0];export default film;
