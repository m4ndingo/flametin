import {createCoastalRock} from '../src/coastal-rock-geometry.js';
import {createNeutralStudy} from './neutral-element-study.js';
// Exact specimens of source bedrock, normalized once across both revisions.
const opts={seed:810,bounds:{min:[1,-4,-18],max:[14,2.4,25]},lighthouse:{center:[5,2,-5],radius:1.7}};
const study=createNeutralStudy({prefix:'coastal-rock',kinds:['headland'],getObjects:(_kind,role)=>createCoastalRock({...opts,revision:role==='before'?'baseline':'refined'}),getRepresentative:()=>({id:'lumen-promontory-bedrock',options:opts}),getView:()=>({ground:false,camera:{eye:[-1.6,.72,1.4],target:[-.10,.14,.12],fov:36,near:.025,far:40},alternateCamera:{eye:[-1.5,1.3,.28],target:[-.03,.15,.06],fov:42,near:.025,far:40},notes:'Same isolated actual rock mass, neutral matte gray, identical scale, camera, environment, light. No ocean or lighthouse.'})});
export const films=study.films;
export const diagnosticMetadata=study.diagnosticMetadata;
