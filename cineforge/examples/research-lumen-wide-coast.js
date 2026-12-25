import {createCoastalRock} from '../src/coastal-rock-geometry.js';
import {widenCoastalForeground,createShoreSamplerFromMesh} from '../src/coastal-foreground-geometry.js';
import {createStormOcean} from '../src/storm-ocean-geometry.js';
import {lumenCoastOptions} from './lumen-scene.js';
import {film as control} from './research-lumen-baseline.js';
export const foregroundOptions={startZ:0,fullZ:20,shift:6.4};
const rock=createCoastalRock({...lumenCoastOptions,revision:'baseline'})[0];
export const widenedRock={...rock,mesh:widenCoastalForeground(rock.mesh,foregroundOptions)};
export const widenedShore=createShoreSamplerFromMesh(widenedRock.mesh,0);
const waterMaterial={kind:'water',color:[.10,.19,.23],roughness:.09,grain:.58,metallic:0};
const foamMaterial={kind:'snow',color:[.78,.83,.83],roughness:.88,grain:.38,metallic:0};
const ocean=createStormOcean({id:'lumen-ocean',bounds:{x:[-65,20],z:[-60,28]},seed:410,level:0,quality:'high',shoreDistance:widenedShore,waterMaterial,foamMaterial});
export function applyWideCoast(frame,t=frame.time){let changed=false;const repl=ocean.objectsAt(t,{revision:'baseline',foam:'none'});return {...frame,objects:frame.objects.flatMap(o=>{if(o.id===widenedRock.id)return [{...o,mesh:widenedRock.mesh}];if(o.groupId==='lumen-ocean'){if(changed)return [];changed=true;return repl;}return [o];})};}
export const film={...control,id:'lumen-wide-coast',title:'LUMEN · Costa diagonal',description:'Experimento de composición: ensancha costa real hacia el primer plano, no mueve cámara, luz, faro ni material. Oleaje mismo seed, reajuste litoral calculado de la malla.',frame:t=>applyWideCoast(control.frame(t),t)};
