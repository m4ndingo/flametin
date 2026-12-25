import {film as current} from './research-horologium-smooth-cock.js';
import {createWatchBed} from '../src/watch-bed.js';
const bed=createWatchBed();
/** Only the original mainplate mesh is replaced. No camera, materials, lights,
 * movement, animation, or other objects are changed. */
export function applyWatchBed(f){return {...f,objects:f.objects.map(o=>o.id==='horologium-base-drilled-mainplate'?{...o,mesh:bed.mesh}:o)};}
export const film={...current,id:'horologium-bed',title:'HOROLOGIUM · Cama mecanizada con rebajes',description:'Rebajes ciegos y anulares de base tallada en malla cerrada, conservando los diez taladros, asientos y suelo. Misma geometría restante, materiales, cámara e iluminación.',frame:t=>applyWatchBed(current.frame(t))};
export default film;
