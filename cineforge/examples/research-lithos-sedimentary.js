import {film as current} from './research-lithos-fractured.js';
export const film={...current,id:'lithos-sedimentary',title:'LITHOS · Sedimento mineral',description:'Experimento aislado: solo material de los 39 sillares del muro. Misma geometría, cámara, luz, color base y rugosidad de entrada, musgo y terreno idénticos.',frame(t){const f=current.frame(t);return {...f,objects:f.objects.map(o=>o.id.startsWith('lithos-stone-')?{...o,material:{...o.material,kind:'sedimentary-rock'}}:o)};}};
export default film;
