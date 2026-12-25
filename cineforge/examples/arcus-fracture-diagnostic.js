import {inspectArcus} from './arcus-scene.js';
import {createNeutralStudy} from './neutral-element-study.js';
const study=createNeutralStudy({prefix:'arcus-fracture-neutral',kinds:['arch'],getObjects:(_kind,role)=>inspectArcus(role==='before'?'eroded':'fractured').arch,
getRepresentative:(_kind,role)=>({id:inspectArcus(role==='before'?'eroded':'fractured').arch[0].id,note:'Actual source hero, identical topology, common normalized A/B pose.'}),
getView:(_kind,{targetHeight})=>({ground:false,camera:{eye:[.2,targetHeight+.32,5.6],target:[0,targetHeight,0],fov:29,near:.025,far:40},alternateCamera:{eye:[2.9,targetHeight+.99,4.7],target:[0,targetHeight,0],fov:29,near:.025,far:40},notes:'Same gray material and light at same camera; lower frontal and alternate oblique.'})});
export const films=study.films;
export const diagnosticMetadata=study.diagnosticMetadata;
