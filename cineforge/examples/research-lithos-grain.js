import {film as current} from './research-lithos-composed.js';
export const film={...current,id:'lithos-grain',title:'LITHOS · Grano mineral',description:'Experimento aislado: redistribuir escalas de relieve y pigmento al detalle mineral, únicamente sillares. Mismos 39 IDs, forma, cámara, fondo, sol y exposición.',frame(t){const f=current.frame(t);return {...f,objects:f.objects.map(o=>o.id.startsWith('lithos-stone-')?{...o,material:{...o.material,kind:'sedimentary-rock-grain'}}:o)};}};
export default film;
