import {film as current} from './research-ceramica-active.js';
/** A light-color-only test with normalized Rec.709 linear illuminant luma.
 * This is an appearance calibration, not measured camera white balance. */
export function applyNeutralDaylight(frame){
 const y=c=>.2126*c[0]+.7152*c[1]+.0722*c[2],target=[1,.94,.87],old=frame.sun.color,f=y(old)/y(target);
 return {...frame,sun:{...frame.sun,color:target.map(x=>x*f)}};
}
export const film={...current,id:'ceramica-daylight',title:'CERÁMICA · Luz de día menos cálida',description:'Experimento aislado: solo color de luz direccional, luminancia lineal nominal conservada. Misma geometría, exposición y apertura angular.',frame:t=>applyNeutralDaylight(current.frame(t))};export default film;
