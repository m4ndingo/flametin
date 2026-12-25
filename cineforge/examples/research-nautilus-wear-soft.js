import {film as prior} from './research-nautilus-wear.js';
const cache=new WeakMap();
function material(o){if(o.material?.kind!=='phase-pigment-worn')return o;let result=cache.get(o);if(result)return result;result={...o,material:{...o.material,grain:.48}};cache.set(o,result);return result;}
export const film={...prior,id:'nautilus-wear-soft',title:'NAUTILUS · Desgaste moderado',description:'Experimento del mismo material con una intensidad de microacabado menor; solo cambia el parámetro grain.',frame(t){const f=prior.frame(t);return {...f,objects:f.objects.map(material)};}};
export default film;
