/** Isolated vacuum illumination test: no imported models, no atmospheric geometry. */
import {sphere,box} from '../src/geometry.js';
const matte={color:[.75,.78,.82],roughness:.55,metallic:0,grain:0};
const silver={color:[.80,.84,.88],roughness:.24,metallic:.95,grain:0};
const objects=[
{id:'matte',mesh:sphere(.60,48,32),material:matte,position:[-.86,0,0],rotation:[0,0,0],scale:[1,1,1]},
{id:'metal',mesh:sphere(.60,48,32),material:silver,position:[.86,0,0],rotation:[0,0,0],scale:[1,1,1]},
{id:'support',mesh:box(3.2,.14,.7),material:matte,position:[0,-.74,0],rotation:[0,0,0],scale:[1,1,1]}
];
const environment={skyTop:[0,0,0],skyHorizon:[0,0,0],fogColor:[0,0,0],fogDensity:0,ambient:.38,exposure:1,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterPointMode:'physical-approx'};
const frame=(t,vacuum)=>({time:t,objects,camera:{eye:[0,.16,4.8],target:[0,0,0],fov:36,near:.03,far:40},sun:{direction:[-.8,.57,.40],color:[1,.97,.94],intensity:1.55,angularRadius:.013},environment:{...environment,...(vacuum?{vacuum:{}}:{})},shadowTarget:[0,0,0],shadowRadius:2.5});
const sunFrame=(t,vacuum)=>{let f=frame(t,vacuum);return {...f, sun:{...f.sun,direction:[0,.18,-1],angularRadius:.045}}};
export const films=[{id:'vacuum-legacy',title:'Vacuum legacy control',duration:2,fps:24,frame:t=>frame(t,false)},{id:'vacuum-opt-in',title:'Vacuum explicit environment',duration:2,fps:24,frame:t=>frame(t,true)},{id:'vacuum-sun-legacy',title:'Legacy sky disk control',duration:2,fps:24,frame:t=>sunFrame(t,false)},{id:'vacuum-sun-opt-in',title:'Vacuum sun disk',duration:2,fps:24,frame:t=>sunFrame(t,true)}];
