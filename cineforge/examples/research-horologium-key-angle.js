import {film as current} from './research-horologium-combined.js';
export function applyWatchKeyAngle(f){return {...f,sun:{...f.sun,direction:[-.64,.86,.54]}};}
export const film={...current,id:'horologium-key-angle',title:'HOROLOGIUM · Luz lateral frontal',description:'Sólo dirección de luz hacia frente-izquierda, mismo color, intensidad, ambiente, materiales y cámara.',frame:t=>applyWatchKeyAngle(current.frame(t))};export default film;
