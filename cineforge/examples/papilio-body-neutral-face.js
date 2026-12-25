import {createButterflyBody} from '../src/butterfly-body.js';
import {applyButterflyFaceRefinement} from '../src/butterfly-body-face-v2.js';
import {films as originals} from './papilio-body-neutral.js';
const neutral=originals.find(f=>f.id==='papilio-body-neutral-refined'),production=originals.find(f=>f.id==='papilio-body-neutral-material');
export const films=[neutral,production].map((src,i)=>({...src,id:'papilio-body-face-'+(i?'material':'neutral'),title:'PAPILIO · Face refinement '+(i?'material':'neutral'),description:'Same pose: narrowed head, inset eyes and actual forehead setae, other objects unchanged.',frame(t){const f=src.frame(t),body=applyButterflyFaceRefinement(createButterflyBody({revision:'refined'}));return {...f,objects:[...body.objects.map(o=>i?o:{...o,material:f.objects[0].material}),f.objects.at(-1)]};}}));
export const film=films[0];export default film;
