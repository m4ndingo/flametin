import {film as current} from './research-horologium-machined-normals.js';
export function applyWatchBrassTint(f){
 return {...f,objects:f.objects.map(o=>o.material.kind==='brass'&&['gear','wheel','lower-wheel','lower-pinion'].includes(o.part)?{...o,material:{...o.material,color:[.72,.59,.37]}}:o)};
}
export const film={...current,id:'horologium-metal-tint',title:'HOROLOGIUM · Color latón satinado',description:'Experimento sólo albedo/tinte de ruedas de latón: menos naranja saturado, misma rugosidad, metalizado, grano, luz y geometría.',frame:t=>applyWatchBrassTint(current.frame(t))};export default film;
