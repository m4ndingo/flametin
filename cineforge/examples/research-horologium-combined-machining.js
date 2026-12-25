import {film as current} from './research-horologium-combined.js';
import {withMachiningPhase} from '../src/machining-phase.js';
const phaseCache=new WeakMap(),radial=new Set(['gear','wheel','annular-bezel','lower-wheel','lower-pinion']),planar=new Set(['drilled-mainplate','perforated-bridge','cock','upper-joined-plate','joined-plate']);
export function applyCombinedMachining(f,{pitch=.065}={}){
 return {...f,objects:f.objects.map(o=>{
  if(!['brass','steel'].includes(o.material?.kind)||(!radial.has(o.part)&&!planar.has(o.part)&&o.id!=='horologium-bridge-upper-joined-plate'))return o;
  const r=radial.has(o.part),key=(r?'radial':'parallel')+':'+pitch;let options=phaseCache.get(o.mesh);if(!options){options=new Map();phaseCache.set(o.mesh,options);}
  if(!options.has(key))options.set(key,withMachiningPhase(o.mesh,{mode:r?'radial':'parallel',axis:r?[0,1,0]:[.67,0,1],pitch}));
  return {...o,mesh:options.get(key),material:{...o.material,kind:'machined-metal'}};
 })};
}
export const film={...current,id:'horologium-combined-machining',title:'HOROLOGIUM · Metal mecanizado sobre ensamble',description:'Experimento sobre ensamble final: sólo respuesta de microfase local en metal de caras anchas, paso .065, color/roughness/metallic/grain nominales conservados. No textura ni anisotropía BRDF completa.',frame:t=>applyCombinedMachining(current.frame(t))};export default film;
