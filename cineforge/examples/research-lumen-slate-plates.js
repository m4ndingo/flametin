import {createCoastalSlatePlates} from '../src/coastal-slate-plates.js';
import {lumenCoastOptions} from './lumen-scene.js';
import {films} from './research-lumen-variants.js';
const control=films.find(f=>f.id==='lumen-coast'),replacement=createCoastalSlatePlates(lumenCoastOptions)[0];
export const film={...control,id:'lumen-slate-plates',title:'LUMEN · Placas de pizarra',description:'Experimento opcional D: plano inclinado por placa pétrea, juntas talladas entre placas y costa congelada.',frame(t){const f=control.frame(t);return {...f,objects:f.objects.map(o=>o.id===replacement.id?{...o,mesh:replacement.mesh}:o)};}};
