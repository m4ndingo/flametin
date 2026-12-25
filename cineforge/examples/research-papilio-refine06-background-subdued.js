import {film as current} from './research-papilio-refine05-raised-combined.js';
import {createMacroFrustumGarden} from '../src/macro-frustum-garden.js';
let garden;
/** Controlled backdrop-only proof. The more distant open garden has less
 * repetitive leaf silhouettes, varied crown shapes and muted true pigments.
 * Still real meshes/materials, no optical DOF or artificial blur. */
export function applyPapilioFrustumGardenSubdued(f){
 garden??=createMacroFrustumGarden({camera:f.camera,seed:3061,layout:'subdued'});
 return {...f,objects:[...f.objects.filter(o=>o.groupId!=='papilio-distant-garden'),...garden.objects]};
}
export const film={...current,id:'papilio-refine06-background-subdued',title:'PAPILIO · Sotobosque lejano de contraste contenido',description:'Candidato aislado de fondo más distante y menos denso, con hojas cerradas, tallos enraizados y terreno ondulado procedurales. Misma mariposa, hoja, pose, cámara, luz y materiales de primer plano. Sin desenfoque óptico activo.',frame:t=>applyPapilioFrustumGardenSubdued(current.frame(t))};
export default film;
