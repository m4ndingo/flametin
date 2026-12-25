import {film as current} from './research-horologium-machined-normals.js';
export function applyWatchBaseTint(f){
 return {...f,objects:f.objects.map(o=>o.part==='drilled-mainplate'?{...o,material:{...o.material,color:[.32,.32,.31]}}:o)};
}
export const film={...current,id:'horologium-base-tint',title:'HOROLOGIUM · Albedo placa base',description:'Experimento de material solamente: placa base más oscura para separar las piezas, conserva rugosidad y metalizado, luz, cámara y geometría.',frame:t=>applyWatchBaseTint(current.frame(t))};export default film;
