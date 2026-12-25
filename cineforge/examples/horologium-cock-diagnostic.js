import {film as current} from './research-horologium-smooth-joined.js';
import {film as revised} from './research-horologium-smooth-cock.js';
import {createNeutralStudy} from './neutral-element-study.js';
// Actual selected scene before/after. Only one mesh differs; all placements,
// neutral lighting, gray material, camera and normalization shared.
const study=createNeutralStudy({
 prefix:'horologium-cock',kinds:['cock','assembly'],
 getObjects:(kind,role)=>(role==='before'?current:revised).frame(4).objects.filter(o=>kind==='cock'?o.id==='h-balance-cock':o.groupId==='h-balance-balance'),
 getRepresentative:kind=>({id:kind==='cock'?'h-balance-cock':'h-balance-balance',note:kind==='cock'?'Actual isolated machined balance cock with central through bore and support foot.':'Actual balance assembly, one replaced cock mesh; no other shapes edited.'}),
 getOrigin:()=>[-.5,0,2.4],
 getView:kind=>kind==='cock'?{ground:false,camera:{eye:[1.2,5.4,4.0],target:[0,.12,0],fov:29,near:.025,far:40},notes:'Same isolated actual bridge, neutral matte gray; silhouette and true aperture visible.'}:{ground:false,camera:{eye:[2.45,3.8,4.7],target:[0,.60,0],fov:29,near:.025,far:40},notes:'Same actual balance assembly, shared camera, normalization and neutral gray.'}
});
export const films=study.films;export const diagnosticMetadata=study.diagnosticMetadata;
