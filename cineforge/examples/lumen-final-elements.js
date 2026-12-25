import {film as current} from './research-lumen-composition.js';
import {film as baseScene} from './research-lumen-baseline.js';
import {plane} from '../src/geometry.js';
const neutral={color:[.47,.47,.47],roughness:.82,metallic:0,grain:0};
const sun={direction:[-.6,.75,.45],color:[1,1,1],intensity:2.4};
const environment={skyTop:[.19,.20,.21],skyHorizon:[.30,.30,.30],fogColor:[.30,.30,.30],fogDensity:0,ambient:.46,exposure:1};
const base={duration:8,fps:24,cues:[],hasClouds:false};
const floor=(w,d,y)=>({id:'neutral-floor',mesh:plane(w,d,1,1),material:{...neutral,color:[.19,.19,.19]},position:[0,y,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false});
const make=(id,kind,variant)=>({...base,id,title:'LUMEN · '+kind+' '+variant,description:'Mismo material neutral, cámara y luz. Sólo malla y proporción.',frame(t){
 const s=(variant==='base'?baseScene:current).frame(t);let camera,objects;
 if(kind==='faro'){objects=s.objects.filter(o=>o.id.startsWith('lumen-faro-')).map(o=>({...o,position:[0,0,0],material:neutral}));objects.push(floor(40,40,-.01));camera={eye:[11,7,23],target:[0,6,0],fov:36,near:.05,far:100};}
 else {objects=s.objects.filter(o=>o.id==='lumen-promontory-bedrock').map(o=>({...o,material:neutral}));objects.push(floor(130,130,-4.05));camera={eye:[-14,11,30],target:[6,-.10,1],fov:43,near:.1,far:180};}
 return {objects,camera,time:t,sun,environment,shadowRadius:28,shadowTarget:[0,0,0]};
}});
export const films=['faro','costa'].flatMap(kind=>['base','final'].map(variant=>make('lumen-neutral-'+kind+'-'+variant,kind,variant)));export const film=films[0];export default film;
