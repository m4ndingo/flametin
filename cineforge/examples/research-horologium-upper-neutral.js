import {film as before} from './research-horologium-active.js';
import {film as after} from './research-horologium-upper.js';
import {film as windows} from './research-horologium-upper-windows.js';
import {film as asymmetric} from './research-horologium-upper-asymmetric.js';
const matte={kind:'default',color:[.49,.49,.49],roughness:.82,metallic:0,grain:0};
const filter=o=>o.id.startsWith('horologium-bridge-')||o.id.startsWith('h-balance-train-');
export const films=[['before',before],['after',after],['windows',windows],['asymmetric',asymmetric]].map(([label,f])=>({...f,id:'horologium-upper-neutral-'+label,title:'HOROLOGIUM · Upper bridge neutral '+label,description:'Puente, pies, tornillos y cojinetes aislados, sin materiales originales; cámara/luz neutralizadas e idénticas.',frame(t){const s=f.frame(t);return {...s,objects:s.objects.filter(filter).map(o=>({...o,material:matte})),camera:{eye:[.6,8.5,4.2],target:[0,.9,-1.0],fov:48,near:.04,far:80},sun:{direction:[-.65,.85,.55],color:[1,1,1],intensity:2.1,angularRadius:.13},environment:{skyTop:[.38,.38,.38],skyHorizon:[.42,.42,.42],fogColor:[.4,.4,.4],fogDensity:0,ambient:.55,exposure:1,rasterLightingMode:'physical-approx'},lights:[]};}}));
export const film=films[1];export default film;
