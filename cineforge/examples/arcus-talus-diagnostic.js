import {film as before} from './research-arcus-refine08-arch.js';
import {film as after} from './research-arcus-refine08-combined.js';
const gray={color:[.58,.58,.58],roughness:.72,metallic:0,grain:0,kind:'default'};
const sun={direction:[-.91,.29,.26],color:[1,1,1],intensity:3};
const environment={skyTop:[.26,.26,.26],skyHorizon:[.46,.46,.46],fogColor:[.40,.40,.40],fogDensity:0,ambient:.46,exposure:1};
const views={left:{eye:[-4.9,1.65,7.8],target:[-5.8,.7,.35],fov:48,near:.06,far:240},right:{eye:[6.5,1.05,4.9],target:[6.75,.4,.15],fov:45,near:.06,far:240}};
export const films=['left','right'].flatMap(side=>[['before',before],['after',after]].map(([role,src])=>({
 id:'arcus-talus-neutral-'+side+'-'+role,title:'ARCUS · Base neutra '+side+' '+role,duration:2,fps:24,description:'Mismos objetos y material neutro; única adición son dos faldones y detritos reales. Cámara de detalle a pie de arco.',
 frame(t){let f=src.frame(4);return{...f,time:t,camera:views[side],sun,environment,shadowTarget:[0,1,0],shadowRadius:15,objects:f.objects.filter(o=>!o.id.startsWith('arcus-mesa-')).map(o=>({...o,material:gray}))};},cues:[]
})));
