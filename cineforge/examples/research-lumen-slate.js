import {createCoastalSlate} from '../src/coastal-slate-geometry.js';
import {lumenCoastOptions} from './lumen-scene.js';
import {films} from './research-lumen-variants.js';
const control=films.find(f=>f.id==='lumen-coast');
const replacement=createCoastalSlate(lumenCoastOptions)[0];
export function applyCoastalSlate(frame){return {...frame,objects:frame.objects.map(o=>o.id===replacement.id?{...o,mesh:replacement.mesh}:o)};}
export const film={...control,id:'lumen-slate',title:'LUMEN · Pizarra fracturada',description:'Experimento de geometría: promontorio, estratos quebrados, misma costa marina, cámara, luz, materiales y demás objetos.',frame:t=>applyCoastalSlate(control.frame(t))};
