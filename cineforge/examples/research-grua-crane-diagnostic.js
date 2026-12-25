import {createHarborCrane} from '../src/harbor-crane.js';
import {box} from '../src/geometry.js';
const matte={color:[.54,.54,.54],roughness:.7,metallic:0,grain:0};
const floor={id:'neutral-floor',groupId:'diagnostic',mesh:box(55,.2,55),position:[0,-.12,0],rotation:[0,0,0],scale:[1,1,1],material:{...matte,color:[.35,.35,.35]}};
function make(id,revision){const crane=createHarborCrane({revision});const objects=[...crane.objects.map(o=>({...o,material:matte})),floor];
return {id,title:'GRÚA · Geometría neutra '+revision,description:'Diagnóstico aislado, solo geometría de grúa, cámara y material neutro fijos.',duration:1,fps:24,frame(t){return {time:t,objects,camera:{eye:[0,4.0,41],target:[0,10.1,0],fov:48,near:.1,far:300},sun:{direction:[-.45,.85,.66],color:[1,1,1],intensity:2.1},environment:{skyTop:[.25,.25,.25],skyHorizon:[.48,.48,.48],fogColor:[.45,.45,.45],fogDensity:0,ambient:.6,exposure:1},shadowTarget:[0,9,0],shadowRadius:28}}};}
export const films=[make('grua-crane-neutral-base','baseline'),make('grua-crane-neutral-refined','refined')];
