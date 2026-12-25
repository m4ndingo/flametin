import {film as current} from './research-papilio-refine05-wing-hind2-probe.js';
import {applyButterflyAnatomyDetail} from '../src/butterfly-anatomy-v3.js';
// Distinct pose candidate, compared separately so shape and pose are not
// confounded. Same camera, light, seed, materials and leaf.
export const film={...current,id:'papilio-refine05-raised-combined',title:'PAPILIO · Alas elevadas y anatomía articulada',description:'Ensamble experimental separado: alas anteriores elevadas, posteriores más bajas, alas afiladas y venación curva, ojos compuestos y patas articuladas. Se conserva cámara, luz, semilla, materiales y hoja; la pose alar sí cambia. Fuente no publicada.',frame(t){const f=current.frame(t);return {...f,objects:applyButterflyAnatomyDetail(f).objects};}};
export default film;
