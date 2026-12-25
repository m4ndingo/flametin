import {film as current} from './research-lithos.js';
import {film as fractured} from './research-lithos-fractured.js';
import {createNeutralStudy} from './neutral-element-study.js';
const kinds=['stone','wall'];
function objects(kind,role){const frame=(role==='before'?current:fractured).frame(4);if(kind==='stone')return frame.objects.filter(o=>o.id==='lithos-stone-1-6');return frame.objects.filter(o=>o.id.startsWith('lithos-stone-')&&o.position[0]>-.4&&o.position[0]<2.5);}
const study=createNeutralStudy({prefix:'lithos-fracture',kinds,getObjects:objects,getRepresentative:kind=>({id:kind,note:kind==='wall'?'Actual course segment x∈(-.4,2.5), 10+ adjacent stones.':'Real source stone lithos-stone-1-6; former wavy relief versus plane-formed block.'}),getView:(kind,{targetHeight})=>kind==='stone'?{camera:{eye:[1.1,targetHeight+1.0,6.1],target:[0,targetHeight,0],fov:28,near:.025,far:40},alternateCamera:{eye:[-2.6,targetHeight+1.7,5.1],target:[0,targetHeight,0],fov:28,near:.025,far:40},notes:'Same isolated surface from actual scene stone. Common gray material, front and alternate angle.'}:{ground:false,camera:{eye:[2.0,targetHeight+.50,6.6],target:[0,targetHeight,0],fov:28,near:.025,far:40},alternateCamera:{eye:[-2.1,targetHeight+.85,6.0],target:[0,targetHeight,0],fov:29,near:.025,far:40},notes:'Adjacent dry stones from four courses, same cameras/pair transform.'}});
export const films=study.films;
export const diagnosticMetadata=study.diagnosticMetadata;
