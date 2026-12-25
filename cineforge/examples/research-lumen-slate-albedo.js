import {film as current} from './research-lumen-v2-active.js';
export function applySlateAlbedo(f){
 return {...f,objects:f.objects.map(o=>o.id==='lumen-promontory-bedrock'?{...o,material:{...o.material,color:[.26,.28,.29]}}:o)};
}
export const film={...current,id:'lumen-slate-albedo',title:'LUMEN · Albedo de pizarra',description:'Experimento óptico aislado sobre geometría refinada: valor de albedo del promontorio, sin cambiar rugosidad, grano, luz, exposición, cielo ni geometría.',frame:t=>applySlateAlbedo(current.frame(t))};export default film;
