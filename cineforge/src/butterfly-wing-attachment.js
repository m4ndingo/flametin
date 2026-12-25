/** Opt-in lateral attachment of closed procedural butterfly wing membranes.
 * Uses actual local thorax triangle cross-sections, not an ellipsoid guess.
 * A whole wing assembly is translated along the shared lateral axis, so all
 * of its pigment/vein/scale geometry, normals, topology and material survive.
 * Translation-only unit-scale local frames, convex-at-root thorax slices,
 * and the paired top/bottom root topology from createButterflyWings are
 * required. This is a geometric attachment, not a flapping joint simulator.
 */
function translation(o){
 const v=o.position??[0,0,0];
 if(v.length!==3||!Array.from(v).every(Number.isFinite)||
    o.rotation?.some(x=>x!==0)||o.scale?.some(x=>x!==1))
   throw new RangeError('attachment requires translation-only unit-scale objects');
 return Array.from(v);
}
export function membraneRootVertices(o){
 if(o.part!=='wing-membrane'||!o.mesh?.positions)throw new TypeError('expected procedural wing membrane');
 const p=o.mesh.positions,n=p.length/6;
 if(!Number.isInteger(n)||n<2)throw new RangeError('expected equal top/bottom membrane vertex counts');
 const top=Array.from(p.subarray(0,3)),bottom=Array.from(p.subarray(n*3,n*3+3));
 if(![...top,...bottom].every(Number.isFinite)||Math.hypot(...top.map((x,j)=>x-bottom[j]))>.03)
   throw new RangeError('expected paired membrane root vertices');
 const pos=translation(o);
 return [top,bottom].map(p=>p.map((x,j)=>x+pos[j]));
}
export function thoraxLateralBounds(thorax,y,z){
 if(!thorax?.mesh?.positions||!thorax.mesh.indices)throw new TypeError('expected thorax triangulation');
 const [ox,oy,oz]=translation(thorax),P=thorax.mesh.positions,I=thorax.mesh.indices,hits=[];
 y-=oy;z-=oz;
 for(let k=0;k<I.length;k+=3){
  const a=I[k]*3,b=I[k+1]*3,c=I[k+2]*3,dy=P[b+1]-P[a+1],dz=P[b+2]-P[a+2],ey=P[c+1]-P[a+1],ez=P[c+2]-P[a+2],det=dy*ez-dz*ey;
  if(Math.abs(det)<1e-14)continue;
  const uy=y-P[a+1],uz=z-P[a+2],u=(uy*ez-uz*ey)/det,v=(dy*uz-dz*uy)/det;
  if(u < -1e-9||v < -1e-9||u+v > 1+1e-9)continue;
  hits.push(ox+P[a]+u*(P[b]-P[a])+v*(P[c]-P[a]));
 }
 hits.sort((a,b)=>a-b);
 const unique=hits.filter((x,j)=>j===0||x-hits[j-1]>1e-7);
 if(unique.length!==2)throw new RangeError('thorax slice must have two distinct boundary hits, got '+unique.length);
 return unique;
}
function rootRecord(thorax,root){
 const bounds=thoraxLateralBounds(thorax,root[1],root[2]);
 return {root,bounds,signedClearance:Math.min(root[0]-bounds[0],bounds[1]-root[0])};
}
/** By default target the posterior pair only. Any groups can be selected
 * explicitly, e.g. [left fore, right fore]. Solve a shared feasible X shift
 * for each selected wing's two roots and take the minimum magnitude. Existing
 * already-attached wings are left byte/identity-exact. Fail closed if there
 * is no safe translation within the specified limit. */
export function attachButterflyWingRoots(frame,{thoraxId=null,groups=null,clearance=.009,maxShift=.045}={}){
 if(!Array.isArray(frame?.objects)||!Number.isFinite(clearance)||clearance<0||!Number.isFinite(maxShift)||maxShift<=0)
   throw new TypeError('invalid wing attachment input');
 const os=frame.objects,thoraces=os.filter(o=>thoraxId?o.id===thoraxId:o.part==='thorax');
 if(thoraces.length!==1)throw new RangeError('expected one selected thorax mesh');
 const thorax=thoraces[0],membranes=os.filter(o=>o.part==='wing-membrane');
 const chosen=groups??membranes.filter(o=>o.groupId?.endsWith('-hind')).map(o=>o.groupId);
 if(!Array.isArray(chosen)||!chosen.length||new Set(chosen).size!==chosen.length||chosen.some(x=>typeof x!=='string'))throw new RangeError('invalid wing group selection');
 const shifts=new Map(),reports=[];
 for(const group of chosen){
  const matches=membranes.filter(o=>o.groupId===group);
  if(matches.length!==1)throw new RangeError('expected one membrane for '+group);
  const membrane=matches[0],before=membraneRootVertices(membrane).map(p=>rootRecord(thorax,p));
  let lo=-maxShift,hi=maxShift;
  for(const {root,bounds} of before){lo=Math.max(lo,bounds[0]+clearance-root[0]);hi=Math.min(hi,bounds[1]-clearance-root[0]);}
  if(lo>hi)throw new RangeError('no bounded attachment translation for '+group);
  const shift=Math.max(lo,Math.min(hi,0)),after=before.map(r=>rootRecord(thorax,[r.root[0]+shift,r.root[1],r.root[2]]));
  if(after.some(r=>r.signedClearance<clearance-1e-8))throw new Error('root section penetration failed '+group);
  shifts.set(group,shift);reports.push({group,shift,before,after});
 }
 const objects=os.map(o=>{
  const dx=shifts.get(o.groupId);
  if(!dx)return o;
  const pos=translation(o);return {...o,position:[pos[0]+dx,pos[1],pos[2]]};
 });
 return {...frame,objects,wingAttachment:{method:'minimum whole-group lateral translation constrained by two actual thorax section intervals',clearance,maxShift,reports}};
}
