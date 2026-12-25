// Actual existing anatomy scene, only antenna shape differs by variant.
import {film as current} from './research-papilio-anatomy.js';
import {applyButterflyAntennaRefinement} from '../src/butterfly-antenna-v2.js';
export const films=['raised','tall','arched'].map(pose=>({...current,id:'papilio-antenna-'+pose,title:'PAPILIO · Raised antenna '+pose,description:'Same anatomy frame and lighting, only two antenna paths revised.',frame(t){const f=current.frame(t);return {...f,objects:applyButterflyAntennaRefinement({objects:f.objects},{pose}).objects};}}));
export const film=films[1];export default film;
