import {film as current} from './research-lithos-mineral-micro.js';
export const film={...current,id:'lithos-mineral-varied',title:'LITHOS · Microfacetas minerales variadas',description:'Experimento ID29: mezcla analítica de dos orientaciones minerales filtradas para evitar vetas repetitivas; únicamente cambia tipo material de 39 sillares.',frame(t){const f=current.frame(t);return {...f,objects:f.objects.map(o=>o.id.startsWith('lithos-stone-')?{...o,material:{...o.material,kind:'mineral-microfacet-varied'}}:o)};}};
export default film;
