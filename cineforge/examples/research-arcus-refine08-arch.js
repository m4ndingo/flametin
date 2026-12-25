import {film as current} from './research-arcus-eroded.js';
import {createSandstoneArch} from '../src/sandstone-arch.js';
let hero;
export function applyArcusLocalLedges(f){
 hero??=createSandstoneArch({seed:29171,detail:'localized-ledges'});
 const others=f.objects.filter(o=>o.groupId!=='arcus-arch');
 return {...f,objects:[...hero,...others]};
}
export const film={...current,id:'arcus-refine08-arch',title:'ARCUS · Estratos y fracturas localizadas',description:'Experimento aislado: micro y meso fracturas geológicas localizadas, se conserva material, suelo, cámara y luz.',frame:t=>applyArcusLocalLedges(current.frame(t))};
export default film;
