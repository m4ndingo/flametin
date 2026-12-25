import {film as current} from './research-papilio-refine05-wing.js';
import {applyButterflyAnatomyDetail} from '../src/butterfly-anatomy-v3.js';
// Independent wing-shape and body-detail candidates, same pose and camera.
// Source-only pending owner-safe archive migration. No catalog promotion.
export const film={...current,id:'papilio-refine05-combined',title:'PAPILIO · Anatomía y alas afinadas',description:'Ensamble experimental: alas de ápice estrecho, venación curvada y fina, ojos integrados y patas articuladas con seis contactos. Misma cámara, luz, semilla y materiales que el activo. Fuente no publicada.',frame(t){const f=current.frame(t);return {...f,objects:applyButterflyAnatomyDetail(f).objects};}};
export default film;
