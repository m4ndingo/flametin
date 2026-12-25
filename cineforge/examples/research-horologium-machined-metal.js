import {film as current} from './research-horologium-macro-camera.js';
import {withMachiningPhase} from '../src/machining-phase.js';
// Chosen by semantic component; the shader itself has no watch-specific
// coordinates. Radial meshes have their axis at local origin; cut bridges
// and plate faces use a planar exact linear phase. Tiny polished screws,
// bearings/ruby, axles, and the blue spring preserve their authored finish.
const radialParts=new Set(['gear','wheel','annular-bezel']);
const planarParts=new Set(['drilled-mainplate','perforated-bridge','cock']);
const phaseCache=new WeakMap();
function phaseFor(mesh,radial){
 let values=phaseCache.get(mesh);if(!values){values=new Map();phaseCache.set(mesh,values);}
 const mode=radial?'radial':'parallel';
 if(!values.has(mode))values.set(mode,withMachiningPhase(mesh,{mode,axis:radial?[0,1,0]:[.67,0,1],pitch:.035}));
 return values.get(mode);
}
export function applyWatchMachining(frame,{enabled=true}={}){
 return {...frame,objects:frame.objects.map(o=>{
  const m=o.material;if(!m||!['brass','steel'].includes(m.kind))return o;
  const radial=radialParts.has(o.part),planar=planarParts.has(o.part);
  if(!radial&&!planar)return o;
  return {...o,mesh:phaseFor(o.mesh,radial),material:enabled?{...m,kind:'machined-metal'}:m};
 })};
}
const make=(id,enabled)=>({...current,id,title:enabled?'HOROLOGIUM · Acabado mecanizado':'HOROLOGIUM · Control fase inactiva',description:enabled?'Acabado de metal direccional opcional mediante fase local y microrrelieve de sombreado. Color, grano, rugosidad, metalizado, luz, cámara y geometría de escena conservados; no BRDF anisótropo.':'Mismas mallas y fase local, material previo sin activar. Control para comparación causal.',frame:t=>applyWatchMachining(current.frame(t),{enabled})});
export const films=[make('horologium-machined-control',false),make('horologium-machined-metal',true)];export const film=films[1];export default film;
