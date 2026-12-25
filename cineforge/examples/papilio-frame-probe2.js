import {createPapilio,papilioEnvironment,papilioSun} from './papilio-scene.js';
const cam=(eye,target,fov)=>({eye,target,fov,near:.035,far:90});
const env={...papilioEnvironment,fogDensity:.019,ambient:.68,exposure:1.04};
const sun={...papilioSun,direction:[-.6,.87,-.32],color:[1,.86,.61],intensity:3.0};
const make=(id,foreSpread,hindSpread,eye,target,fov)=>createPapilio({id,foreSpread,hindSpread,background:'far',camera:cam(eye,target,fov),sun,environment:env});
export const films=[make('papilio-probe-d',.98,.45,[.65,2.9,-5.3],[0,.49,0],33),make('papilio-probe-e',1.04,.52,[.85,3.3,-5.1],[0,.53,0],33),make('papilio-probe-f',.45,1.02,[.65,3.0,-5.3],[0,.53,0],33)];export const film=films[0];export default film;
