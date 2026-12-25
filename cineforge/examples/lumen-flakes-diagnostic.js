import {film as current} from './research-lumen-active.js';
import {film as revised} from './research-lumen-flakes.js';
import {createNeutralStudy} from './neutral-element-study.js';
// Actual source specimen, not a reconstruction; shared normalization,
// close foreground crop, constant neutral gray and white studio lighting.
const study=createNeutralStudy({prefix:'lumen-flakes',kinds:['coast'],getObjects:(_kind,role)=>(role==='before'?current:revised).frame(4).objects.filter(o=>o.id==='lumen-promontory-bedrock'),getRepresentative:()=>({id:'lumen-promontory-bedrock',note:'Actual full active coast; close view of sea-facing foreground shelves, no lighthouse or water.'}),getView:()=>({ground:false,camera:{eye:[-.95,.66,1.65],target:[-.10,.29,.72],fov:36,near:.025,far:40},alternateCamera:{eye:[-.95,1.15,.85],target:[0,.28,.66],fov:40,near:.025,far:40},notes:'Same isolated actual rock mass, same neutral gray matte, scale, camera, environment, direction. No reference as asset.'})});
export const films=study.films;export const diagnosticMetadata=study.diagnosticMetadata;
