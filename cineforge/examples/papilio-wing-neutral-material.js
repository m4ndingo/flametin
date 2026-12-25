import {createButterflyWings} from '../src/butterfly-wings.js';
const camera={eye:[.55,3.8,-5.7],target:[0,.49,0],fov:34,near:.035,far:90};
const sun={direction:[-.45,.85,-.45],color:[1,.88,.68],intensity:3.2,angularRadius:.15};
const environment={skyTop:[.14,.20,.12],skyHorizon:[.035,.059,.024],fogColor:[.055,.091,.037],fogDensity:.019,ambient:.74,exposure:1.04,rasterLightingMode:'physical-approx',rasterSkyMode:'physical-approx',rasterFogMode:'physical-approx',rasterPointMode:'physical-approx',toneMap:{shadows:.19,highlights:.44}};
const build=scalePalette=>({id:'papilio-wing-scales-'+scalePalette,title:'PAPILIO · material de escamas '+scalePalette,description:'Aislamiento de alas anatómicas, cámara/pose/luz de la escena, sólo color de escamas difiere. Geometría exacta; grupos materiales re-particionados.',duration:2,fps:24,cues:[],frame:t=>({time:t,camera,sun,environment,shadowRadius:5,shadowTarget:[0,0,0],lights:[],objects:createButterflyWings({revision:'anatomy',foreSpread:.65,hindSpread:.42,pitch:-.30,seed:511,scalePalette})})});
export const films=['legacy','matched'].map(build);export const film=films[0];export default film;
