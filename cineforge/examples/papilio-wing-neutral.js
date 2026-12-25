import {createButterflyWings} from '../src/butterfly-wings.js';
const gray={kind:'default',color:[.54,.54,.54],roughness:.72,metallic:0,grain:0};
const camera={eye:[.35,3.8,-6.4],target:[0,.55,-.05],fov:36,near:.06,far:30};
const sun={direction:[-.8,.70,-.35],color:[1,1,1],intensity:2.05,angularRadius:.15};
const environment={skyTop:[.25,.25,.25],skyHorizon:[.36,.36,.36],fogColor:[.27,.27,.27],fogDensity:0,ambient:.5,exposure:1.04,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx'};
const dorsalCamera={eye:[.6,5.7,-4.15],target:[0,.48,0],fov:36,near:.06,far:30};
const build=(revision,neutral,dorsal=false,pitch=0)=>({id:'papilio-wing-'+(pitch?'pitched-':'')+(dorsal?'dorsal-':'')+(neutral?'neutral-':'color-')+revision,title:'PAPILIO · alas aisladas '+revision,description:'Aislamiento de ala procedural, sin imagen de referencia, iluminación y cámara constantes. Material gris en las capturas neutras.',duration:2,fps:24,cues:[],frame:t=>({time:t,camera:dorsal?dorsalCamera:camera,sun,environment,shadowRadius:6,shadowTarget:[0,0,0],lights:[],objects:createButterflyWings({revision,spread:.48,pitch,...(dorsal?{foreSpread:.55,hindSpread:.40}:{}),seed:511}).map(o=>neutral?{...o,material:gray}:o)})});
export const films=['baseline','shape','refined','anatomy'].flatMap(x=>[build(x,true),build(x,false),build(x,true,true),build(x,false,true)]).concat([build('anatomy',true,true,.38),build('anatomy',false,true,.38)]);export const film=films[0];export default film;
