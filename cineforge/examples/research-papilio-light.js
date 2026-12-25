import {film as current} from './research-papilio-material.js';
/** Lighting-only alternatives, same geometry/camera/pose/materials. No false
 * transmission or volumetric ray; near fill/rim is a point emitter. */
const key={direction:[-.81,.56,-.14],color:[1,.79,.43],intensity:3.2,angularRadius:.15};
export const films=[{...current,id:'papilio-light-raking',title:'PAPILIO · Luz cálida rasante',description:'Sol rasante lateral cálido, ambiente/exposición congelados; ninguna geometría/material se altera.',frame(t){const f=current.frame(t);return {...f,sun:key};}}, {...current,id:'papilio-light-rim',title:'PAPILIO · Luz de borde',description:'Se añade una luz puntual cálida detrás de la mariposa, manteniendo luz principal, materiales y cámara originales; no es fuente de área ni rayos volumétricos.',hasLocalLights:true,frame(t){const f=current.frame(t);return {...f,lights:[{position:[-2.6,2.1,2.7],color:[1,.62,.22],intensity:16.5}]};}}];export const film=films[0];export default film;
