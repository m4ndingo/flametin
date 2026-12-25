import {film as before} from './research-lumen-active.js';
import {film as after} from './research-lumen-far-swell.js';
const matte={kind:'stone',color:[.47,.47,.47],roughness:1,metallic:0,grain:0};
const isolate=(f,id)=>({...f,id,title:'LUMEN · Mar lejano neutro '+id,description:'Sólo superficie oceánica real; cámara original, material mate neutral y luz fija, sin espuma, reflejos ni otros elementos. No es el render de catálogo.',frame:t=>{
 const state=f.frame(t);
 const water=state.objects.find(o=>o.id==='lumen-ocean-water');
 return {...state,objects:[{...water,material:matte}],sun:{direction:[-.66,.24,-.71],color:[1,1,1],intensity:1.5,angularRadius:.08},lights:[],environment:{...state.environment,skyTop:[.25,.25,.25],skyHorizon:[.25,.25,.25],fogColor:[.25,.25,.25],fogDensity:0,ambient:.55,exposure:1,clouds:{enabled:false},toneMap:{shadows:0,highlights:0}}};
}});
export const films=[isolate(before,'lumen-far-neutral-before'),isolate(after,'lumen-far-neutral-after')];export const film=films[0];export default film;
