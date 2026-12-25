import {film as current} from './research-horologium-active.js';
import {createAsymmetricWindowedUpperWatchPlate} from '../src/watch-upper-refine-windows.js';
const plate=createAsymmetricWindowedUpperWatchPlate();
export function applyAsymmetricUpperWatchPlate(f){return {...f,objects:f.objects.map(o=>o.id==='horologium-bridge-upper-joined-plate'?{...o,mesh:plate}:o)};}
export const film={...current,id:'horologium-upper-asymmetric',title:'HOROLOGIUM · Puente de hombros asimétricos',description:'Experimento únicamente geométrico: hombros más recortados y dos ventanas anguladas verdaderas en puente central, seis taladros originales. Fija materiales, cámara, luz, pose y resto de mundo.',frame:t=>applyAsymmetricUpperWatchPlate(current.frame(t))};
export default film;
