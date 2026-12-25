import {film as current} from './research-lithos-v2-active.js';
export const film={...current,description:current.description+' Preview de frondas densas con reflexión solar foliar conservadora; sin transmisión posterior aproximada.',frame(t){
 const f=current.frame(t);return {...f,objects:f.objects.map(o=>['leaf','foliage'].includes(o.material?.kind)&&o.category==='moss'&&o.part?.startsWith('fronds-')?{...o,material:{...o.material,kind:'leaf-reflect-parity'}}:o)};
}};
export default film;
