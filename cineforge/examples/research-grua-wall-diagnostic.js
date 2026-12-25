import {film as current} from './research-grua-pavement-active.js';
import {calibrateWallAlbedo} from './research-grua-wall-fill.js';
// Isolate same real wall faces and runoff/tidal meshes, no normalisation,
// no substitute display geometry, same neutral lighting, actual materials.
const camera={eye:[6.5,-1.2,36],target:[4,-2,24],fov:29,near:.06,far:180};
const sun={direction:[-.55,.74,.72],color:[1,1,1],intensity:2.4};
const environment={skyTop:[.25,.25,.25],skyHorizon:[.45,.45,.45],fogColor:[.45,.45,.45],fogDensity:0,ambient:.65,exposure:1};
function film(id,change){return {...current,id,title:'GRÚA · Muro aislado '+id,frame(t){const f=change(current.frame(t));return {...f,objects:f.objects.filter(o=>['seawall','seawall-stains'].includes(o.groupId)),camera,sun,environment,shadowTarget:[4,-2,24],shadowRadius:16};}};}
export const films=[film('grua-wall-close-before',x=>x),film('grua-wall-close-after',calibrateWallAlbedo)];
