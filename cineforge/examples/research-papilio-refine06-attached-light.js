import {film as current} from './research-papilio-refine06-attachment.js';
import {applyPapilioBalancedKey} from './research-papilio-refine06-light.js';
/** Integrates only independently tested posterior root attachment and
 * the balanced directional key. Camera, angular pose, seed, material
 * and original backdrop are held fixed. No active catalogue change. */
export const film={...current,id:'papilio-refine06-attached-light',title:'PAPILIO · Unión posterior y equilibrio solar',description:'Candidato de fuente. Raíces posteriores insertadas en tórax; sol más frontal, sin cambiar cámara, materiales ni fondo.',frame:t=>applyPapilioBalancedKey(current.frame(t))};
export default film;
