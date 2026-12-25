import {film as current} from './research-horologium-active.js';
import {createSculptedUpperWatchPlate} from '../src/watch-upper-refine.js';
const plate=createSculptedUpperWatchPlate();
export function applySculptedUpperWatchPlate(f){
 return {...f,objects:f.objects.map(o=>o.id==='horologium-bridge-upper-joined-plate'?{...o,mesh:plate}:o)};
}
export const film={...current,id:'horologium-upper',title:'HOROLOGIUM · Puente superior fresado abierto',description:'Experimento de geometría aislado: contorno implícito de seis soportes y cinco nervios curvos unidos, seis taladros reales y bisel, fija cámara/luz/materiales; no simulación estructural ni del escape.',frame:t=>applySculptedUpperWatchPlate(current.frame(t))};
export default film;
