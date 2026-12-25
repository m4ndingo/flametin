import {film as lithos} from './research-lithos-v2-active.js';
import {silvae} from './silvae.js';
const leaf=o=>['leaf','foliage'].includes(o.material?.kind);
const wrap=(f,id,select)=>({...f,id,title:f.title+' · Hoja P/R',description:'Experimento: aproximar superficie raster al mismo pigmento, rugosidad y normal de la hoja física. Kind GPU 12 y demás valores efectivos idénticos; no cambia transmisión ni luz.',frame(t){const a=f.frame(t);return {...a,objects:a.objects.map(o=>leaf(o)&&select(o)?{...o,material:{...o.material,kind:'leaf-surface-parity'}}:o)};}});
export const films=[wrap(lithos,'lithos-leaf-surface-parity',o=>o.category==='moss'&&o.part?.startsWith('fronds-')),wrap(silvae,'silvae-leaf-surface-parity',()=>true)];
export const film=films[0];export default film;
