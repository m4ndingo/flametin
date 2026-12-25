import {film as current} from './research-horologium-ensemble.js';
import {applyJoinedWatchHousing} from './research-horologium-joined.js';
import {applyAuxiliaryReduction} from './research-horologium-reduction.js';
import {applyMachinedGearNormals} from './research-horologium-machined-normals.js';
import {applyWatchBrassTint} from './research-horologium-metal-tint.js';
import {applyWatchBaseTint} from './research-horologium-base-tint.js';
import {applyWatchDiagonalCamera2} from './research-horologium-macro-diagonal2.js';
// Chosen individual hypotheses recomposed, not image manipulation. Brass tint
// precedes adding the lower stage so the deeper bronze retains its own finish.
export const film={...current,id:'horologium-combined',title:'HOROLOGIUM · Ensamble, placa y dirección artística',description:'Dientes involuta finos, radios abiertos, volante y espiral, puente superior continuo, reducción inferior, normales de tapas, color de latón y placa más oscura; cámara macro diagonal. Sin texturas externas ni referencia como entrada.',frame:t=>applyWatchDiagonalCamera2(applyMachinedGearNormals(applyAuxiliaryReduction(applyWatchBaseTint(applyWatchBrassTint(applyJoinedWatchHousing(current.frame(t)))))))};export default film;
