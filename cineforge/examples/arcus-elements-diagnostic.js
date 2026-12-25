import {inspectArcus} from './arcus-scene.js';
import {createNeutralStudy} from './neutral-element-study.js';
// Actual source instances. Unchanged terrain elements are controls, not improvements.
const kinds=['arch','stone','mesa'];
function selected(kind,role){
 const set=inspectArcus(role==='before'?'baseline':'eroded');
 if(kind==='arch')return set.arch;
 const collection=kind==='stone'?set.terrain.stones:set.terrain.mesas;
 if(!collection?.length)throw Error('Missing native terrain representative: '+kind);
 return [collection[0]];
}
const study=createNeutralStudy({prefix:'arcus-neutral',kinds,getObjects:selected,
 getRepresentative:(kind,role)=>({id:selected(kind,role)[0].id,note:kind==='arch'?'Actual welded bridge including two supports; common origin and scale.':'Actual scene representative, geometry unchanged across arch intervention.'}),
 getView:(kind,{targetHeight})=>kind==='arch'?{ground:false,camera:{eye:[.2,targetHeight+.32,5.6],target:[0,targetHeight,0],fov:29,near:.025,far:40},alternateCamera:{eye:[2.9,targetHeight+.99,4.7],target:[0,targetHeight,0],fov:29,near:.025,far:40},notes:'Same gray material and light at same camera; lower frontal and alternate oblique. Source solid extends below ground.'}:{}});
export const films=study.films;
export const diagnosticMetadata=study.diagnosticMetadata;
