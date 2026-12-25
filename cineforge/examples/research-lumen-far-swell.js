import {film as current} from './research-lumen-active.js';
import {compositionFrame} from './research-lumen-composition.js';
import {raiseAmbient,whitewash} from './research-lumen-polish.js';
import {darkenHorizon} from './research-lumen-calibration.js';
import {applyStormGrade} from './research-lumen-grade.js';
import {applyWaterPreview} from './research-lumen-water-parity.js';
export const film={...current,id:'lumen-far-swell',title:'LUMEN · Oleaje lejano LOD',description:'Experimento: sólo oleaje real dispersivo del anillo lejano, con transición C1 y filtrado por LOD; costa, espuma, materiales y cámara conservados.',frame:t=>applyWaterPreview(applyStormGrade(whitewash(raiseAmbient(darkenHorizon(compositionFrame(t,{foamProfile:'lace',coastalThreshold:.18,horizonProfile:'swell-lod'}))))))};export default film;
