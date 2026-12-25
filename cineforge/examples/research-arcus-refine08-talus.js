import {film as current} from './research-arcus-eroded.js';
import {inspectArcus} from './arcus-scene.js';
import {createSandstoneTalus} from '../src/sandstone-talus.js';
const caches=new WeakMap();
export function applyArcusTalus(f,terrain=inspectArcus('eroded').terrain){
 const arch=f.objects.filter(o=>o.groupId==='arcus-arch');
 if(!arch.length)throw Error('Missing arch');
 let byTerrain=caches.get(arch[0]);if(!byTerrain){byTerrain=new WeakMap();caches.set(arch[0],byTerrain);}
 let detritus=byTerrain.get(terrain);
 if(!detritus){const result=createSandstoneTalus({archObjects:arch,terrain,seed:8229});detritus=Array.isArray(result)?result:result.objects;byTerrain.set(terrain,detritus);}
 return {...f,objects:[...f.objects,...detritus]};
}
export const film={...current,id:'arcus-refine08-talus',title:'ARCUS · Pie de detritus mineral',description:'Experimento aislado: fragmentos y faldón real de roca alrededor de raíces, sin alterar arco, terreno ni iluminación.',frame:t=>applyArcusTalus(current.frame(t))};
export default film;
