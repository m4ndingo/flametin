import {createLithosDiagnostic,film} from './research-lithos.js';
import {createNeutralStudy} from './neutral-element-study.js';
const kinds=['stone','wall','moss','ground'];
function objects(kind,role){const baseline=role==='before';
 if(kind==='wall')return createLithosDiagnostic('wall',{baseline}).filter(o=>o.category==='stone'&&o.position[0]>-.4&&o.position[0]<2.5);
 if(kind==='ground')return createLithosDiagnostic('ground',{baseline}).filter(o=>o.category==='stone'&&o.position[0]>-.5&&o.position[0]<.5&&o.position[2]<1.6);
 return createLithosDiagnostic(kind,{baseline});
}
const study=createNeutralStudy({prefix:'lithos-neutral',kinds,getObjects:objects,getRepresentative:kind=>({id:kind,note:kind==='wall'?'Actual course segment, center x∈(-.4,2.5); no remeshing.':kind==='ground'?'Actual loose stone subset near x0; no terrain flattening.':'Actual scene objects.'}),getView:(kind,{targetHeight})=>kind==='stone'?{camera:{eye:[1.1,targetHeight+1.0,6.1],target:[0,targetHeight,0],fov:28,near:.025,far:40},alternateCamera:{eye:[-2.6,targetHeight+1.7,5.1],target:[0,targetHeight,0],fov:28,near:.025,far:40},notes:'Same isolated surface from actual scene rock, gray material, primary front and alternate angle.'}:kind==='wall'?{ground:false,camera:{eye:[2.0,targetHeight+.50,6.6],target:[0,targetHeight,0],fov:28,near:.025,far:40},alternateCamera:{eye:[-2.1,targetHeight+.85,6.0],target:[0,targetHeight,0],fov:29,near:.025,far:40},notes:'Adjacent dry stones from four courses, same cameras/pair transform.'}:kind==='moss'?{ground:false,notes:'Unchanged moss geometry is an unchanged control, no claim of improvement.'}:undefined});
export const films=study.films;
export const diagnosticMetadata=study.diagnosticMetadata;
