import {film as active} from './research-grua-active.js';
/** Independent calibration of the corrugated cabin PAINT, not an engineering
 * material assignment. Preserve all metal frames, window glazing, roof and
 * structural members. Chapa zincada pintada appears slate-grey in photographs;
 * use subdued ageing rather than over-pronounced eroded plaster patches.
 * No image sampled; values are artistic estimates, not measured reflectance. */
export const isCabinPaint=o=>o.groupId==='crane-cabin'&&o.material.kind==='aged-plaster'&&(o.part==='housing'||o.part==='side-service-door'||o.part.startsWith('corrugation-'));
export function calibrateCabinPaint(frame){return {...frame,objects:frame.objects.map(o=>{
 if(!isCabinPaint(o))return o;
 const housing=o.part==='housing';
 return {...o,material:{...o.material,color:housing?[.64,.65,.665]:[.67,.68,.69],roughness:housing?.66:.61,grain:.19}};
})};}
export const film={...active,id:'grua-cabin-paint',title:'GRÚA · Chapa pintada de la cabina',description:'Subprueba aislada del albedo, rugosidad y desgaste de la chapa: sin cambios de iluminación, piedra ni geometría.',frame:t=>calibrateCabinPaint(active.frame(t))};
export default film;
