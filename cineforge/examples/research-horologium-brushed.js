import {film as current} from './research-horologium-active.js';
import {withMachiningPhase} from '../src/machining-phase.js';
// Object-local scalar phase determines the brush orientation; no dependency
// on world coordinates, so a rigid object carries its machining direction.
const radial=new Set(['gear','wheel','annular-bezel','lower-wheel','lower-pinion']);
const planar=new Set(['drilled-mainplate','six-bore-scalloped-plate','cock']);
const cache=new WeakMap();
function brushMesh(mesh,mode){
 let variants=cache.get(mesh);if(!variants){variants=new Map();cache.set(mesh,variants);}
 if(!variants.has(mode))variants.set(mode,withMachiningPhase(mesh,{mode,axis:mode==='radial'?[0,1,0]:[.67,0,1],pitch:.075}));
 return variants.get(mode);
}
export function applyWatchBrush(frame,{enabled=true}={}){
 return {...frame,objects:frame.objects.map(o=>{
  const kind=o.material?.kind;if(!['brass','steel'].includes(kind))return o;
  if(!radial.has(o.part)&&!planar.has(o.part))return o;
  const mesh=brushMesh(o.mesh,radial.has(o.part)?'radial':'parallel');
  return {...o,mesh,material:enabled?{...o.material,kind:'brushed-metal'}:o.material};
 })};
}
const make=(id,enabled)=>({...current,id,title:enabled?'HOROLOGIUM · GGX anisótropo':'HOROLOGIUM · Control fase inactiva',description:enabled?'Respuesta anisótropa opt-in; orientación local de fase, GGX elíptico, Smith y muestreo VNDF coherentes. Albedo, roughness, metallic, grain, luz, cámara y geometría congelados. Entorno raster isotrópico aproximado.':'Mismo atributo local de fase y material original; control causal.',frame:t=>applyWatchBrush(current.frame(t),{enabled})});
export const films=[make('horologium-brushed-control',false),make('horologium-brushed',true)];export const film=films[1];export default film;
