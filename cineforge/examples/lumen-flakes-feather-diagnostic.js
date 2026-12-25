import {film as current} from './research-lumen-flakes.js';
import {film as revised} from './research-lumen-flakes-feather.js';
import {createNeutralStudy} from './neutral-element-study.js';
const study=createNeutralStudy({prefix:'lumen-flakes-feather',kinds:['coast'],getObjects:(_kind,role)=>(role==='before'?current:revised).frame(4).objects.filter(o=>o.id==='lumen-promontory-bedrock'),getRepresentative:()=>({id:'lumen-promontory-bedrock',note:'Actual full active coast; close view of sea-facing foreground shelves and preserved boundary.'}),getView:()=>({ground:false,camera:{eye:[-.95,.66,1.65],target:[-.10,.29,.72],fov:36,near:.025,far:40},alternateCamera:{eye:[-.95,1.15,.85],target:[0,.28,.66],fov:40,near:.025,far:40},notes:'Identical to original flakes neutral camera. Only local preservation-seam transition factor differs.'})});
export const films=study.films;export const diagnosticMetadata=study.diagnosticMetadata;
