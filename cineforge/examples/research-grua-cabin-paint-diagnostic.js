import {film as base} from './research-grua-active.js';
import {film as revision} from './research-grua-cabin-paint.js';
const camera={eye:[1.1,10.1,15.2],target:[5.55,7.44,0],fov:36,near:.06,far:90};
const sun={direction:[-.55,.74,.72],color:[1,1,1],intensity:2.4};
const environment={skyTop:[.25,.25,.25],skyHorizon:[.45,.45,.45],fogColor:[.45,.45,.45],fogDensity:0,ambient:.65,exposure:1};
const make=(original,state)=>({...original,id:'grua-cabin-paint-close-'+state,title:'GRÚA · Chapa '+state,description:'Material original frente a pintura calibrada, espécimen aislado a escala original. Misma luz neutra y cámara.',frame(t){const f=original.frame(t);return{...f,objects:f.objects.filter(o=>o.groupId==='crane-cabin'),camera,sun,environment,shadowTarget:[5.55,7.44,0],shadowRadius:8}}});
export const films=[make(base,'before'),make(revision,'after')];
