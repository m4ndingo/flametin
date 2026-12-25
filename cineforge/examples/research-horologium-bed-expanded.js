import {film as current} from './research-horologium-smooth-cock.js';
import {createWatchBed} from '../src/watch-bed.js';
const bed=createWatchBed({revision:'expanded'});
export function applyExpandedWatchBed(f){return {...f,objects:f.objects.map(o=>o.id==='horologium-base-drilled-mainplate'?{...o,mesh:bed.mesh}:o)};}
export const film={...current,id:'horologium-bed-expanded',title:'HOROLOGIUM · Cama con rebajes y cajeados superiores',description:'Experimento de geometría aislado: dos rebajes ciegos adicionales tras las ruedas superiores, uno escalonado, sin modificar los siete rebajes previos ni los diez taladros. Misma geometría restante, materiales, cámara e iluminación.',frame:t=>applyExpandedWatchBed(current.frame(t))};
export default film;
