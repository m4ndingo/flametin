import {createWatchHousing} from '../src/watch-housing.js';
import {createScallopedWatchHousing} from '../src/watch-housing-scalloped.js';
const matte={kind:'default',color:[.49,.49,.49],roughness:.82,metallic:0,grain:0};
const light={direction:[-.65,.85,.55],color:[1,1,1],intensity:2.1,angularRadius:.13};
const environment={skyTop:[.38,.38,.38],skyHorizon:[.42,.42,.42],fogColor:[.4,.4,.4],fogDensity:0,ambient:.55,exposure:1,rasterLightingMode:'physical-approx'};
const cameras={assembly:{eye:[1.4,8.5,8.5],target:[0,.48,0],fov:35,near:.04,far:80},screw:{eye:[-.25,2.4,1.05],target:[-.5,1.29,.22],fov:33,near:.02,far:80}};
const variants={baseline:createWatchHousing({revision:'baseline'}),refined:createWatchHousing({revision:'refined'}),scalloped:createScallopedWatchHousing({revision:'refined'})};
export const films=['baseline','refined','scalloped'].map(revision=>({id:`horologium-housing-neutral-${revision}`,title:`HOROLOGIUM · carcasa neutra ${revision}`,description:'Geometría aislada. Material gris común, cámara y luces fijas, sin otros conjuntos.',duration:8,fps:24,frame(t){return{time:t,objects:variants[revision].map(o=>({...o,material:matte})),camera:cameras.assembly,sun:light,environment,shadowTarget:[0,.4,0],shadowRadius:5.5,lights:[]};}}));export const film=films[0];export default film;
