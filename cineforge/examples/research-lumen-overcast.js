import {films} from './research-lumen-polish.js';
const source=films.find(f=>f.id==='lumen-finish');
export const film={...source,id:'lumen-overcast',title:'LUMEN · Sol difuso casi oculto',description:'Experimento sobre acabado: intensidad direccional 1,20→0,10, mismo color, dirección, disco, ambiente, material y geometría. No simula sombras de nubes.',frame(t){const f=source.frame(t);return {...f,sun:{...f.sun,intensity:.10}};}};export default film;
