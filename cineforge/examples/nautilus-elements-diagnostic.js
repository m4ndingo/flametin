import {createNautilusDiagnostic,film} from './research-nautilus.js';
import {createNeutralStudy} from './neutral-element-study.js';
// Actual source meshes from baseline/refined scene. No replacement shapes.
const kinds=['shell','sand','shore','pebble'];
const study=createNeutralStudy({
 prefix:'nautilus-neutral',kinds,
 getObjects:(kind,role)=>createNautilusDiagnostic(kind,{baseline:role==='before'}),
 getRepresentative:(kind)=>film.inventory?.find(x=>x.type===kind||x.id===kind||kind==='pebble'&&x.id==='pebble-01')??{type:kind},
 getView:(kind,{targetHeight})=>kind==='shell'?{
  camera:{eye:[1.65,targetHeight+1.35,6.2],target:[0,targetHeight,0],fov:28,near:.025,far:40},
  alternateCamera:{eye:[-.25,targetHeight*.58,6.3],target:[.05,targetHeight*.8,0],fov:28,near:.025,far:40},
  notes:'Hero spiral front oblique primary view and lower front view toward the open chamber. Both A/B have identical camera and floor.'
 }:kind==='sand'||kind==='shore'?{
  ground:false,
  camera:{eye:[2.15,targetHeight+1.85,3.8],target:[0,targetHeight,0],fov:34,near:.025,far:40},
  alternateCamera:{eye:[-.85,targetHeight+2.35,2.4],target:[0,targetHeight,0],fov:33,near:.025,far:40},
  notes:'Shared full-mesh surface view. The isolated sand/shore group is not placed on an artificial floor.'
 }:undefined
});
export const films=study.films;
export const diagnosticMetadata=study.diagnosticMetadata;
