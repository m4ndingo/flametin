import {film as current} from './research-lumen-baseline.js';
import {createLighthouse} from '../src/lighthouse-geometry.js';
import {createCoastalRock} from '../src/coastal-rock-geometry.js';
import {lumenFaroOptions,lumenCoastOptions} from './lumen-scene.js';
const radius=2.5;
export const wideCoastOptions={...lumenCoastOptions,lighthouse:{...lumenCoastOptions.lighthouse,radius:radius+.05}};
export const wideFaroOptions={...lumenFaroOptions,radius};
const replacements=new Map(),lighthouse=new Map();
export function applyWideTower(f,{tower='baseline',coast='baseline'}={}){
 if(!lighthouse.has(tower))lighthouse.set(tower,createLighthouse({...wideFaroOptions,revision:tower}));
 if(!replacements.has(coast))replacements.set(coast,createCoastalRock({...wideCoastOptions,revision:coast})[0]);
 return {...f,objects:[...lighthouse.get(tower),...f.objects.filter(o=>!o.id.startsWith('lumen-faro-')).map(o=>o.id===replacements.get(coast).id?replacements.get(coast):o)]};
}
export const film={...current,id:'lumen-proportion',title:'LUMEN · Proporción del faro',description:'Ensancha exclusivamente el perfil radial del faro (1,65→2,50m); soporte inferior ampliado al mismo nivel. Misma cámara, altura, luz y materiales.',frame:t=>applyWideTower(current.frame(t))};export default film;
