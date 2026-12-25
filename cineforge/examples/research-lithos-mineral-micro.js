import {film as current} from './research-lithos-active.js';
export const film={...current,id:'lithos-mineral-micro',title:'LITHOS · Microfacetas minerales',description:'Experimento material agnóstico ID28: microfacetas minerales y pigmentación filtradas. Cambia únicamente el tipo de material de 39 sillares, idénticas forma, cámara, sol, exposición, musgo y bosque.',frame(t){const f=current.frame(t);return {...f,objects:f.objects.map(o=>o.id.startsWith('lithos-stone-')?{...o,material:{...o.material,kind:'mineral-microfacet'}}:o)};}};
export default film;
