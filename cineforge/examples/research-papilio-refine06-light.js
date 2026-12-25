import {film as current} from './research-papilio-refine05-raised-combined.js';

/**
 * Two lighting-only alternatives for the frozen raised-combined frame:
 * 1. a more frontal/elevated warm key; 2. the original lateral key and a
 * cooler finite point fill modelling a reflector outside the composition.
 * These are alternative hypotheses, not two accumulated alterations.
 * No global ambient/exposure/material changes; no custom shader.
 */
export function applyPapilioBalancedKey(f) {
 return {...f,sun:{...f.sun,direction:[-.15,.88,-.45]}};
}
export function applyPapilioReflectorFill(f) {
 return {...f,sun:{...f.sun,intensity:2.85},lights:[
   {position:[6,5,-5],color:[.92,.94,1],intensity:115}
 ]};
}
export const films=[
 {...current,id:'papilio-refine06-balanced-key',title:'PAPILIO · Luz frontal elevada',description:'Luz: sólo dirección solar frontal elevada; mantiene el color, la exposición, intensidad, pose y la escena completa.',frame:t=>applyPapilioBalancedKey(current.frame(t))},
 {...current,id:'papilio-refine06-reflector-fill',title:'PAPILIO · Luz lateral con relleno',description:'Luz: sol lateral ligeramente atenuado y punto frío de relleno simulado a distancia, sin afirmar fuente de área. Mantiene ambiente, exposición, pose y geometría.',hasLocalLights:true,frame:t=>applyPapilioReflectorFill(current.frame(t))}
];
export const film=films[0];export default film;
