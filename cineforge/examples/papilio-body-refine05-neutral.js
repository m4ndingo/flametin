import {films as originals} from './papilio-body-neutral-face.js';
import {applyButterflyAnatomyDetail} from '../src/butterfly-anatomy-v3.js';
const source=originals[1];
export const films=[
 {...source,id:'papilio-body-refine05-neutral',title:'PAPILIO · Anatomía aislada actualizada',frame(t){const f=source.frame(t);return {...f,objects:applyButterflyAnatomyDetail(f).objects};}},
 {...source,id:'papilio-body-refine05-neutral-base',title:'PAPILIO · Control anatomía actual',frame:t=>source.frame(t)}
];
export const film=films[0]; export default film;
