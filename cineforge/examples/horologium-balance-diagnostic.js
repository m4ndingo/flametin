import {createWatchBalance} from '../src/watch-balance.js';
import {createNeutralStudy} from './neutral-element-study.js';
// Exact production meshes of one balance and its pivot jewel bearings. Both
// states share the framing, material, gray floor, lighting and display scale.
const study=createNeutralStudy({
 prefix:'horologium-balance',kinds:['assembly','jewel'],
 getObjects:(kind,role)=>createWatchBalance(0,{revision:role==='before'?'baseline':'refined'}).filter(o=>kind==='assembly'?o.groupId==='h-balance-balance':o.id.startsWith('h-balance-train-a-')),
 getRepresentative:kind=>({id:kind==='assembly'?'h-balance-balance':'h-balance-train-a-jewel',note:kind==='assembly'?'Actual isolated watch balance assembly, not rebuilt geometry; cock, open wheel, collet, spiral and jewel seat.':'Actual A-axis seat, faceted pierced jewel and pivot shaft.'}),
 getOrigin:kind=>kind==='assembly'?[-.5,0,2.4]:[-1.6,0,.15],
 getView:kind=>kind==='assembly'?{ground:false,camera:{eye:[2.45,3.8,4.7],target:[0,.60,0],fov:29,near:.025,far:40},alternateCamera:{eye:[1.2,6.1,2.9],target:[0,.72,0],fov:25,near:.025,far:40},notes:'Same isolated balance actual geometry; stable camera, neutral matte gray, no surrounding gear assembly.'}:{ground:false,camera:{eye:[2.0,5.7,3.6],target:[0,1.35,0],fov:31,near:.025,far:40},notes:'Same actual bearing, shaft and jewel in gray; gemstone appearance intentionally not assessed.'}
});
export const films=study.films;export const diagnosticMetadata=study.diagnosticMetadata;
