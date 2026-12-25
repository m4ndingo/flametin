import {createPapilio,papilioEnvironment,papilioSun} from './papilio-scene.js';
const cam=(eye,target,fov)=>({eye,target,fov,near:.035,far:90});
const env={...papilioEnvironment,fogDensity:.019,ambient:.74,exposure:1.04};
const sun={...papilioSun,direction:[-.45,.85,-.45],color:[1,.88,.68],intensity:3.2};
const make=(id,wing,foreSpread,hindSpread,pitch,eye,target,fov)=>createPapilio({id,wings:wing,foreSpread,hindSpread,pitch,background:'far',camera:cam(eye,target,fov),sun,environment:env});
export const films=[make('papilio-probe-j','baseline',.55,.40,.38,[.65,2.9,-5.3],[0,.49,0],33),make('papilio-probe-k','anatomy',.55,.40,.38,[.65,2.9,-5.3],[0,.49,0],33),make('papilio-probe-l','anatomy',.50,.36,.48,[.85,3.2,-5.1],[0,.53,0],33)];export const film=films[0];export default film;
