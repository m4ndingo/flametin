import {film as current} from './research-ceramica-active.js';
import {film as organic} from './research-ceramica-organic-linen.js';
import {box} from '../src/geometry.js';
const gray={color:[.58,.58,.58],roughness:.85,metallic:0,grain:0,kind:'default'};
const floor={id:'linen-diagnostic-table',mesh:box(1.2,.06,1.2),material:{...gray,color:[.35,.35,.35]},position:[.16,-.03,.08],rotation:[0,0,0],scale:[1,1,1],castShadow:false};
function make(source,state){const objects=[...source.frame(4).objects.filter(o=>o.groupId==='ceramica-linen').map(o=>({...o,material:gray})),floor];return{id:'linen-organic-'+state,title:'Lino '+state,description:'Actual prior or organic cloth isolated at true size. Same neutral lights, camera and support plane; no material detail.',duration:2,fps:24,frame(t){return{objects,time:t,camera:{eye:[.41,.4,.56],target:[.16,.018,.08],fov:50,near:.01,far:10},sun:{direction:[-.55,.74,.72],color:[1,1,1],intensity:2.4},environment:{skyTop:[.25,.25,.25],skyHorizon:[.45,.45,.45],fogColor:[.45,.45,.45],fogDensity:0,ambient:.65,exposure:1},shadowTarget:[.16,.02,.08],shadowRadius:1}}};}
export const films=[make(current,'before'),make(organic,'after')];
