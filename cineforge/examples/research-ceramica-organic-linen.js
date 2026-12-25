import {film as current} from './research-ceramica-active.js';
import {deformOrganicLinen} from '../src/linen-organic-geometry.js';
// Actual prior cloth is authored in world-like coordinates, then yawed around
// its centre by -.30. Transform vase support centre into its local x/z frame
// for a conservative no-rise region without altering the cloth footprint.
const c=Math.cos(.30),s=Math.sin(.30),dx=-.16-.16,dz=-.045-.08;
export const organicLinenOptions={center:[.16,0,.08],width:.52,length:.48,seed:285,thickness:.0035,revision:'refined',flatZones:[{center:[0,-.025],radius:.115,fade:.062}],protectedZones:[{center:[c*dx+s*dz,-s*dx+c*dz],radius:.115,fade:.045}]};
const original=current.frame(4).objects.filter(o=>o.groupId==='ceramica-linen'),changed=deformOrganicLinen(original,organicLinenOptions),map=new Map(changed.map(o=>[o.id,o]));
export function applyOrganicLinen(frame){return {...frame,objects:frame.objects.map(o=>map.has(o.id)?{...o,mesh:map.get(o.id).mesh}:o)};}
export const film={...current,id:'ceramica-organic-linen',title:'CERÁMICA · Caída orgánica del lino',description:'Revisión geométrica aislada del paño. Pliegues diagonales más amplios, borde y mesa idénticos, platillo y taza protegidos; mismo material tejido, luz y cámara.',frame:t=>applyOrganicLinen(current.frame(t))};
export default film;
