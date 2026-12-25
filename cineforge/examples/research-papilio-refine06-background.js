import {film as current} from './research-papilio-refine05-raised-combined.js';
import {createMacroFrustumGarden} from '../src/macro-frustum-garden.js';
let garden;
/** Controlled backdrop-only proof. Keep all hero meshes, pose, camera,
 * sun, environments and materials. Replace only distant garden group. */
export function applyPapilioFrustumGarden(f){
 garden??=createMacroFrustumGarden({camera:f.camera,seed:3061});
 return {...f,objects:[...f.objects.filter(o=>o.groupId!=='papilio-distant-garden'),...garden.objects]};
}
export const film={...current,id:'papilio-refine06-background',title:'PAPILIO · Vegetación real en el campo visual',description:'Candidato de fuente aislado. Sustituye solamente el jardín lejano por tallos enraizados, hojas cerradas y terreno ondulado procedurales que ocupan el frustum. Sin desenfoque óptico activo, sin texturas. Misma mariposa, hoja, pose, cámara y luz.',frame:t=>applyPapilioFrustumGarden(current.frame(t))};
export default film;
