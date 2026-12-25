/** Opt-in broad tabletop linen drape, using the exact prior cloth footprint,
 * thickness, hem and mesh topology. Replaces rigid narrow wrinkles with
 * curved, compact-support folds. A height-field approximation (not solver).
 * Real stitches follow the updated triangulated fabric, never float on a
 * separately painted surface. Units metres; no textures or external assets. */
import {mesh} from './geometry.js';
import {createLinenCloth} from './linen-geometry.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t)},compact=x=>{const t=1-x*x;return t>0?t*t*t:0;};
function rng(seed){let n=seed>>>0;return()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);}
const validZone=z=>z&&Array.isArray(z.center)&&z.center.length===2&&z.center.every(Number.isFinite)&&Number.isFinite(z.radius)&&z.radius>0&&Number.isFinite(z.fade??.055)&&(z.fade??.055)>0;
/** Curves are parameterized in normalized cloth units, then scaled to real
 * metre lengths. A smooth profile enters/exits along a single curved crest;
 * lobes are sparse, unequal and explicitly do not cross protected supports. */
export function createOrganicLinenLift({center=[0,0,0],width=.52,length=.48,seed=285,flatZones=[{center:[0,0],radius:.145,fade:.048}],protectedZones=[]}={}){
 if(!Array.isArray(center)||center.length!==3||!center.every(Number.isFinite)||!Number.isFinite(width)||width<=.1||!Number.isFinite(length)||length<=.1||!Number.isInteger(seed)||!Array.isArray(flatZones)||!Array.isArray(protectedZones)||![...flatZones,...protectedZones].every(validZone))throw Error('invalid organic linen options');
 const r=rng(seed+1974),s=Math.min(width/.52,length/.48),jitter=()=> (r()-.5)*.025;
 // x and z in authoring units (.52 x .48 metre specimen), converted to
 // requested instance dimensions. Widths denote entire compact-support
 // half span; FWHM of each fold is substantially wider than a thin ridge.
 const recipe=[
  {a:[-.235,.155],b:[.280,.060],bend:.025,amp:.038,span:.082,asym:.22,peak:.68}, // visible diagonal forefold
  {a:[.177,-.227],b:[.282,.230],bend:-.030,amp:.032,span:.072,asym:-.17,peak:.54}, // side billow along right
  {a:[-.245,-.118],b:[.070,-.247],bend:-.012,amp:.015,span:.057,asym:.12,peak:.50}, // delicate back corner
  {a:[-.262,.040],b:[-.094,.238],bend:.018,amp:.020,span:.061,asym:-.15,peak:.67}, // left edge tucked away
  {a:[.065,-.239],b:[.273,-.139],bend:.023,amp:.018,span:.067,asym:.10,peak:.56} // broad rear rise
 ];
 const folds=recipe.map((f,k)=>{const a=[(f.a[0]+jitter()*.25)*width/.52,(f.a[1]+jitter()*.25)*length/.48],b=[(f.b[0]+jitter()*.25)*width/.52,(f.b[1]+jitter()*.25)*length/.48],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);return{...f,a,axis:[dx/len,dz/len],len,bend:f.bend*s,amp:f.amp*s*(.94+.10*r()),span:f.span*s};});
 const zones=[...flatZones,...protectedZones];
 const weight=(x,z)=>zones.reduce((w,f)=>w*smooth((Math.hypot(x-f.center[0],z-f.center[1])-f.radius)/(f.fade??.055)),1);
 function lift(x,z){
  // x,z are local offsets; no XY distortion. Different fold crests are
  // blended via power norm rather than simply stacked into unrealistic peaks.
  let energy=0;
  for(const f of folds){const dx=x-f.a[0],dz=z-f.a[1],along=dx*f.axis[0]+dz*f.axis[1],t=clamp(along/f.len,0,1),outside=Math.max(-along,along-f.len,0),cap=compact(outside/(f.span*.92));if(cap<=0)continue;
   const drift=f.bend*(4*t*(1-t))*(1-.18*t),lateral=-dx*f.axis[1]+dz*f.axis[0]-drift;
   const span=f.span*(1+f.asym*(lateral>=0?1:-1))*(.84+.21*Math.sin(Math.PI*t));
   const cross=compact(lateral/span);if(cross<=0)continue;
   const envelope=.28+.72*compact((t-f.peak)/.87),value=f.amp*cap*cross*envelope;
   energy+=value**4;
  }
  // Broad corner curl with zero outside its footprint; not a pointed spike.
  const nx=x/(width*.5),nz=z/(length*.5),curl=.0045*s*smooth((Math.abs(nx)-.75)/.25)*smooth((Math.abs(nz)-.71)/.29);
  return weight(x,z)*(Math.pow(energy,.25)+curl);
 }
 return {lift,weight,folds,center,width,length,flatZones,protectedZones};
}
function cloneMeshWithPositions(old,positions){const m=mesh(positions,old.indices);if(old.surfacePhase)m.surfacePhase=old.surfacePhase.slice();if(old.growth)m.growth=old.growth.slice();return m;}
/** Bilinear UV grid is actually triangulated. Query the actual triangle
 * projected into X/Z, preserving thread attachment during Y-only deformation. */
function gridHeight(mesh,N,M,center,width,length){
 const p=mesh.positions,at=(x,z)=>z*(N+1)+x;
 return (x,z)=>{
  const u=(x-center[0])/width+.5,v=(z-center[2])/length+.5,ix=Math.floor(clamp(u,0,1)*N),iz=Math.floor(clamp(v,0,1)*M);
  for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){const a=ix+dx,b=iz+dz;if(a<0||a>=N||b<0||b>=M)continue;const q=[at(a,b),at(a+1,b),at(a,b+1),at(a+1,b+1)];
   for(const ids of [[q[0],q[3],q[1]],[q[0],q[2],q[3]]]){const A=ids[0]*3,B=ids[1]*3,C=ids[2]*3,dx1=p[B]-p[A],dz1=p[B+2]-p[A+2],dx2=p[C]-p[A],dz2=p[C+2]-p[A+2],det=dx1*dz2-dz1*dx2;if(Math.abs(det)<1e-14)continue;const uu=((x-p[A])*dz2-(z-p[A+2])*dx2)/det,vv=(dx1*(z-p[A+2])-dz1*(x-p[A]))/det;if(uu>=-1e-6&&vv>=-1e-6&&uu+vv<=1+1e-6)return p[A+1]+uu*(p[B+1]-p[A+1])+vv*(p[C+1]-p[A+1]);}
  }return null;
 };
}
/** Replace the Y field of genuine generated cloth objects. Expects the same
 * closed two-layer grid produced by the existing refined or baseline API.
 * Preserves all identities, materials, transforms, UV-equivalent surfacePhase,
 * indices and X/Z coordinates. No additional mesh, collision or seam fake. */
export function deformOrganicLinen(objects,options={}){
 const o={center:[0,0,0],width:.52,length:.48,seed:285,revision:'refined',...options},N=o.revision==='baseline'?44:112,M=o.revision==='baseline'?40:104,count=(N+1)*(M+1),f=objects.find(p=>p.part==='closed-woven-fabric-and-folded-hem');
 if(!f||f.mesh.positions.length!==count*2*3)throw Error('organic linen must use real previous shell grid');
 const field=createOrganicLinenLift(o),old=f.mesh,p=old.positions.slice();
 for(let k=0;k<count;k++){
  const a=k*3,b=(count+k)*3,thickness=old.positions[a+1]-old.positions[b+1],y=o.center[1]+field.lift(p[a]-o.center[0],p[a+2]-o.center[2]);
  p[b+1]=y;p[a+1]=y+thickness;
 }
 const next=cloneMeshWithPositions(old,p),before=gridHeight(old,N,M,o.center,o.width,o.length),after=gridHeight(next,N,M,o.center,o.width,o.length);
 return objects.map(obj=>{if(obj===f)return {...obj,mesh:next};if(obj.part!=='metric-hem-stitches')return obj;const pos=obj.mesh.positions.slice();for(let i=0;i<pos.length;i+=3){const a=before(pos[i],pos[i+2]),b=after(pos[i],pos[i+2]);if(a===null||b===null)throw Error('organic hem stitch falls outside real shell');pos[i+1]+=b-a;}return{...obj,mesh:cloneMeshWithPositions(obj.mesh,pos)};});
}
export function createOrganicLinenCloth(options={}){return deformOrganicLinen(createLinenCloth(options),options);}
