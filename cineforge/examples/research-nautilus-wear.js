import {film as prior} from './research-nautilus-material.js';
const cache=new WeakMap();
function surface(o){
 const kind=o.material?.kind;if(kind!=='shell-nacre'&&kind!=='shell-nacre-interior')return o;
 let result=cache.get(o);if(result)return result;
 result={...o,material:{...o.material,kind:kind==='shell-nacre'?'phase-pigment-worn':'phase-laminate-worn'}};
 cache.set(o,result);return result;
}
export const film={...prior,id:'nautilus-wear',title:'NAUTILUS · Pigmento erosionado',description:'Desgaste laminar procedural de fase continua. Misma geometría, fase, base, cámara, luz y entorno que el material inicial; solo cambia el microacabado.',frame(t){const f=prior.frame(t);return {...f,objects:f.objects.map(surface)};}};
export default film;
