import {film as current} from './research-horologium-combined.js';
export function applyNeutralWatchLight(f){return {...f,sun:{...f.sun,color:[.98,.97,.95]}};}
export const film={...current,id:'horologium-neutral-light',title:'HOROLOGIUM · Luz neutra de estudio',description:'Experimento aislado: temperatura cromática del sol hacia luz neutra, mismo ángulo, intensidad, ambiente, cámara y materiales.',frame:t=>applyNeutralWatchLight(current.frame(t))};export default film;
