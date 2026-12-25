import {test} from 'node:test';
import assert from 'node:assert/strict';
import {watchCockOutline,createSmoothBalanceCockMesh,applySmoothWatchBalanceCock} from '../src/watch-balance-cock-v2.js';
import {film as current} from '../examples/research-horologium-smooth-joined.js';
import {film as revised} from '../examples/research-horologium-smooth-cock.js';
const near=(a,b,tol=1e-5)=>assert.ok(Math.abs(a-b)<tol,JSON.stringify({a,b}));
const insideTri=(x,z,a,b,c)=>{
 const cross=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]),p=[x,z],u=cross(a,b,p),v=cross(b,c,p),w=cross(c,a,p);return (u>=-1e-9&&v>=-1e-9&&w>=-1e-9)||(u<=1e-9&&v<=1e-9&&w<=1e-9);
};
function horizontalFaceContains(m,x,z,y){
 const p=m.positions,midx=m.indices;for(let i=0;i<midx.length;i+=3){const q=[midx[i],midx[i+1],midx[i+2]].map(a=>[p[3*a],p[3*a+1],p[3*a+2]]);if(!q.every(a=>Math.abs(a[1]-y)<1e-6))continue;if(insideTri(x,z,...q.map(a=>[a[0],a[2]])))return true;}return false;
}
test('continuous clockwise cock outline, fine chord bound and no angular-folds',()=>{
 const a=watchCockOutline();let maxChord=0;for(let j=0;j<a.length;j++){let p=a[j],q=a[(j+1)%a.length];assert.ok(p[0]*q[1]-p[1]*q[0]<0,'monotone polar contour');maxChord=Math.max(maxChord,Math.hypot(p[0]-q[0],p[1]-q[1]));}
 assert.ok(maxChord<=.0255);near(Math.min(...a.map(v=>v[0])),-1.71,.002);assert.ok(a.length>150);
});
test('cock indexed closed orientable manifold, actual bore, planar support and stud contact',()=>{
 const m=createSmoothBalanceCockMesh(),p=m.positions,i=m.indices,edges=new Map();let vol=0,minArea=Infinity,rmin=Infinity,minY=Infinity,maxY=-Infinity;
 for(let j=0;j<p.length;j+=3){rmin=Math.min(rmin,Math.hypot(p[j],p[j+2]));minY=Math.min(minY,p[j+1]);maxY=Math.max(maxY,p[j+1]);}
 for(let j=0;j<i.length;j+=3){const ids=Array.from(i.subarray(j,j+3)),[a,b,c]=ids.map(x=>Array.from(p.subarray(x*3,x*3+3))),u=b.map((x,k)=>x-a[k]),v=c.map((x,k)=>x-a[k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  minArea=Math.min(minArea,Math.hypot(...n)/2);
  if([a,b,c].every(x=>Math.abs(x[1]-1.37)<1e-6))assert.ok(n[1]>0,'top annulus orientation');
  if([a,b,c].every(x=>Math.abs(x[1]-1.22)<1e-6))assert.ok(n[1]<0,'bottom annulus orientation');
  vol+=a.reduce((s,x,k)=>s+x*n[k],0)/6;
  for(let k=0;k<3;k++){const a=ids[k],b=ids[(k+1)%3],key=Math.min(a,b)+':'+Math.max(a,b),e=edges.get(key)??{n:0,s:0};e.n++;e.s+=a<b?1:-1;edges.set(key,e);}
 }
 assert.ok(minArea>1e-10);assert.ok(vol>0);assert.ok([...edges.values()].every(e=>e.n===2&&e.s===0));assert.equal(p.length/3-edges.size+i.length/3,0);
 // Every horizontal section through the sloped bevel is star-shaped:
 // cross of consecutive interpolated radial points is quadratic in t.
 // Check endpoints plus any interior quadratic maximum, not samples only.
 const count=p.length/3/8,xy=(row,k)=>[p[(row*count+k)*3],p[(row*count+k)*3+2]],cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
 for(const [lo,hi] of [[2,3],[4,5]])for(let k=0;k<count;k++){
  const n=(k+1)%count,a=xy(lo,k),b=xy(lo,n),c=xy(hi,k),d=xy(hi,n),u=c.map((x,j)=>x-a[j]),v=d.map((x,j)=>x-b[j]);
  const C=cross(a,b),B=cross(u,b)+cross(a,v),A=cross(u,v),ts=[0,1];if(A<0){const t=-B/(2*A);if(t>0&&t<1)ts.push(t);}assert.ok(ts.every(t=>A*t*t+B*t+C<0),'bevel section angular monotonicity');
 }

 near(rmin,.20);near(minY,1.22);near(maxY,1.37);
 assert.ok(!horizontalFaceContains(m,0,0,1.22));assert.ok(!horizontalFaceContains(m,0,0,1.37));
 // Bearing shoulder planar top area and support underside at original axes.
 for(let k=0;k<48;k++){
  const t=k*Math.PI*2/48;
  assert.ok(horizontalFaceContains(m,.225*Math.cos(t),.225*Math.sin(t),1.37),'upper jewel seat');
  assert.ok(horizontalFaceContains(m,-1.53+.159*Math.cos(t),.159*Math.sin(t),1.22),'foot radius .16 with tolerance');
  assert.ok(horizontalFaceContains(m,-.87+.034*Math.cos(t),.034*Math.sin(t),1.22),'spring anchor stud');
 }
});
test('only cock mesh changes, all other scene objects and configuration exact',()=>{
 const a=current.frame(4),b=revised.frame(4),c=applySmoothWatchBalanceCock(a);
 assert.equal(a.objects.length,b.objects.length);assert.equal(c.objects.length,a.objects.length);
 assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.sun,b.sun);assert.deepEqual(a.environment,b.environment);assert.deepEqual(a.lights,b.lights);
 const target=a.objects.find(o=>o.id==='h-balance-cock'),x=b.objects.find(o=>o.id===target.id);assert.notDeepEqual(x.mesh,target.mesh);
 for(let i=0;i<a.objects.length;i++){if(a.objects[i].id===target.id){const {mesh:_,...a0}=a.objects[i],{mesh:__,...b0}=b.objects[i];assert.deepEqual(a0,b0);}else{assert.deepEqual(a.objects[i],b.objects[i]);assert.strictEqual(c.objects[i],a.objects[i]);}}
 assert.strictEqual(c.objects.find(o=>o.id===target.id).mesh,applySmoothWatchBalanceCock(a).objects.find(o=>o.id===target.id).mesh,'reused mesh cache');
 assert.throws(()=>applySmoothWatchBalanceCock(a,{objectId:'none'}),/exactly one/);
});
