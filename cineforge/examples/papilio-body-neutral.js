import {createButterflyBody} from '../src/butterfly-body.js';
import {plane} from '../src/geometry.js';
const matte={kind:'default',color:[.47,.47,.47],roughness:.72,metallic:0,grain:0};
const floor={id:'body-neutral-floor',groupId:'body-neutral-floor',category:'environment',part:'ground',mesh:plane(8,8,2,2),material:{kind:'default',color:[.27,.27,.27],roughness:.85,grain:0,metallic:0},position:[0,-.65,0],rotation:[0,0,0],scale:[1,1,1],castShadow:false};
const view={eye:[1.32,.81,-3.1],target:[0,-.03,.02],fov:32,near:.025,far:25};
const sun={direction:[-.60,.82,-.48],color:[1,1,1],intensity:2.2,angularRadius:.13};
const environment={skyTop:[.40,.40,.40],skyHorizon:[.46,.46,.46],fogColor:[.43,.43,.43],fogDensity:0,ambient:.52,exposure:1,rasterLightingMode:'physical-approx'};
export const films=['baseline','refined','material'].map(revision=>({id:'papilio-body-neutral-'+revision,title:'PAPILIO body '+revision,description:'Isolated body geometry with same scale, camera and contact plane; material variant shows actual production tints.',duration:2,fps:24,frame(t){const body=createButterflyBody({revision:revision==='material'?'refined':revision});return {objects:[...body.objects.map(o=>revision==='material'?o:{...o,material:matte}),floor],camera:view,sun,environment,time:t,shadowRadius:2,shadowTarget:[0,0,0],lights:[]};},cues:[]}));
export const film=films[1];export default film;
