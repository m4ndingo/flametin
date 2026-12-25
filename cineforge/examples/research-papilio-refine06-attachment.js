import {film as current} from './research-papilio-refine05-raised-combined.js';
import {attachButterflyWingRoots} from '../src/butterfly-wing-attachment.js';
// Opt-in root correction only: exact same posed membrane meshes and
// associated wing layers, camera, environment, seed and all materials.
export const film={...current,id:'papilio-refine06-attachment',title:'PAPILIO · Unión anatómica de alas posteriores',description:'Ensamble experimental con raíces posteriores en el interior de la sección real del tórax. Sin cambios de cámara, pose angular, iluminación ni material. Fuente no publicada.',frame(t){return attachButterflyWingRoots(current.frame(t),{clearance:.009,maxShift:.035});}};
export default film;
