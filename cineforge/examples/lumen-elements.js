import {createLighthouse} from '../src/lighthouse-geometry.js';
import {createCoastalRock,createCoastalShoreSampler} from '../src/coastal-rock-geometry.js';
import {createStormOcean} from '../src/storm-ocean-geometry.js';
import {plane} from '../src/geometry.js';
import {lumenCoastOptions,lumenFaroOptions} from './lumen-scene.js';
const neutral={color:[.47,.47,.47],roughness:.82,metallic:0,grain:0};
const objectsNeutral=objects=>objects.map(o=>({...o,material:neutral}));
const sun={direction:[-.6,.75,.45],color:[1,1,1],intensity:2.4};
const environment={skyTop:[.19,.20,.21],skyHorizon:[.30,.30,.30],fogColor:[.30,.30,.30],fogDensity:0,ambient:.46,exposure:1};
const base={duration:8,fps:24,cues:[],hasClouds:false};
const floor=(w,d,y)=>({id:'neutral-floor',mesh:plane(w,d,1,1),material:{...neutral,color:[.19,.19,.19]},position:[0,y,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false});
function make(id,kind,revision){return {...base,id,title:'LUMEN · '+kind+' '+revision,description:'Geometría neutral; mismo material, encuadre, luz y semilla; sin textura ni referencia.',frame(t){
 let camera,objects;
 if(kind==='faro'){const l=createLighthouse({...lumenFaroOptions,position:[0,0,0],revision});objects=[...objectsNeutral(l),floor(40,40,-.01)];camera={eye:[11,7,23],target:[0,6,0],fov:36,near:.05,far:100};}
 else if(kind==='costa'){const r=createCoastalRock({...lumenCoastOptions,revision});objects=[...objectsNeutral(r),floor(130,130,-4.05)];camera={eye:[-14,11,25],target:[6,-.10,1],fov:43,near:.1,far:180};}
 else {const o=createStormOcean({id:'lumen-neutral-ocean',bounds:{x:[-15,15],z:[-15,15]},level:0,seed:410,quality:'low',horizon:false});objects=objectsNeutral(o.objectsAt(t,{revision,foam:'none'}));camera={eye:[12,10,20],target:[0,0,0],fov:44,near:.1,far:100};}
 return {objects,camera,time:t,sun,environment,shadowRadius:28,shadowTarget:[0,0,0]};
}}}
export const films=['faro','costa','oleaje'].flatMap(kind=>['baseline','refined'].map(revision=>make('lumen-'+kind+'-neutral-'+revision,kind,revision)));export const film=films[0];export default film;
