import {film as current} from './research-horologium-active.js';
import {createWindowedUpperWatchPlate} from '../src/watch-upper-refine-windows.js';
const plate=createWindowedUpperWatchPlate();
export function applyWindowedUpperWatchPlate(f){return {...f,objects:f.objects.map(o=>o.id==='horologium-bridge-upper-joined-plate'?{...o,mesh:plate}:o)};}
export const film={...current,id:'horologium-upper-windows',title:'HOROLOGIUM · Puente de hombros fresados y ventanas',description:'Experimento únicamente geométrico: placa superior de hombros sustanciales, perímetro recortado y cuatro ventanas ovaladas reales, seis taladros originales, mismo material, cámara, luz y resto de mundo.',frame:t=>applyWindowedUpperWatchPlate(current.frame(t))};
export default film;
