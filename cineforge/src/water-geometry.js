import {mesh} from './geometry.js';
const cache=new WeakMap();
/** Dampen local Y displacements on horizontal water surfaces only.
 * Coordinates, topology and material remain fixed; recompute normals.
 * A local horizontal datum may be supplied. This is not a fluid solver.
 */
export function dampWaterGeometry(frame,{strength=.18,level=null,select=o=>o.material?.kind==='water'}={}){
 if(!Number.isFinite(strength)||strength<0||strength>1||level!=null&&!Number.isFinite(level))throw RangeError('water waves');
 if(strength===1)return frame;
 return {...frame,objects:frame.objects.map(o=>{
  if(!select(o))return o;
  const p=o.mesh.positions;let datum=level;
  if(datum===null){let sum=0;for(let j=1;j<p.length;j+=3)sum+=p[j];datum=sum/(p.length/3);}
  const key=datum+':'+strength;let c=cache.get(o.mesh);if(!c){c=new Map();cache.set(o.mesh,c);}
  if(!c.has(key)){
   const q=p.slice();for(let j=1;j<q.length;j+=3)q[j]=datum+(q[j]-datum)*strength;
   if(c.size>=8)c.delete(c.keys().next().value);
   c.set(key,mesh(q,o.mesh.indices));
  }
  return {...o,mesh:c.get(key)};
 })};
}
