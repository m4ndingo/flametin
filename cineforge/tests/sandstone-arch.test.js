import test from 'node:test';
import assert from 'node:assert/strict';
import {createSandstoneArch} from '../src/sandstone-arch.js';
import {createHash} from 'node:crypto';
const base=createSandstoneArch({detail:'baseline'})[0],refined=createSandstoneArch({detail:'eroded'})[0],fractured=createSandstoneArch({detail:'fractured'})[0],localized=createSandstoneArch({detail:'localized-ledges'})[0];
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>Array.from(a,(x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const hash=a=>createHash('sha256').update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest('hex');
function audit(m){
 const {positions:p,indices:i,normals:n}=m,edges=new Map(),vertices=p.length/3,faces=i.length/3;
 let volume=0,opposite=0,degenerate=0;const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],P=j=>p.subarray(3*j,3*j+3);
 for(let j=0;j<p.length;j+=3)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[j+k]);hi[k]=Math.max(hi[k],p[j+k]);}
 for(let k=0;k<i.length;k+=3){const a=P(i[k]),b=P(i[k+1]),c=P(i[k+2]),v=cross(sub(b,a),sub(c,a)),l=Math.hypot(...v);if(l<1e-8)degenerate++;if(dot(v,n.subarray(i[k]*3,i[k]*3+3))<0)opposite++;volume+=dot(a,cross(b,c))/6;
   for(let j=0;j<3;j++){const x=i[k+j],y=i[k+(j+1)%3],key=Math.min(x,y)*vertices+Math.max(x,y);let e=edges.get(key)??[0,0];e[0]++;e[1]+=x<y?1:-1;edges.set(key,e);}
 }
 return {vertices,faces,volume,lo,hi,degenerate,opposite,welded:[...edges.values()].every(e=>e[0]===2&&e[1]===0),euler:vertices-edges.size+faces};
}
function rayZ(mesh,x,y){const {positions:p,indices:i}=mesh,zs=[];
 for(let k=0;k<i.length;k+=3){
  let a=i[k]*3,b=i[k+1]*3,c=i[k+2]*3,dx=p[b]-p[a],dy=p[b+1]-p[a+1],ex=p[c]-p[a],ey=p[c+1]-p[a+1],det=dx*ey-dy*ex;
  if(Math.abs(det)<1e-12)continue;let u=((x-p[a])*ey-(y-p[a+1])*ex)/det,v=(dx*(y-p[a+1])-dy*(x-p[a]))/det;
  if(u>=0&&v>=0&&u+v<=1)zs.push(p[a+2]+u*(p[b+2]-p[a+2])+v*(p[c+2]-p[a+2]));
 }
 return zs.sort((a,b)=>a-b);
}
test('procedural arch is one consistently welded outward closed volume; bounded triangles and geological proportions',()=>{
 for(const o of [base,refined,fractured,localized]){
  const m=o.mesh,a=audit(m);assert(m.positions.every(Number.isFinite)&&m.normals.every(Number.isFinite));assert.equal(a.faces,94464);
  assert(a.welded);assert.equal(a.euler,2);assert.equal(a.degenerate,0);assert(a.volume>140&&a.volume<180);assert(a.opposite/a.faces<.005);
  assert(a.lo[1]<-1&&a.hi[1]>7.5&&a.hi[1]<8.5);assert((a.hi[0]-a.lo[0])/a.hi[1]>2.1);
 }
});
test('broad opening under continuous lintel, two solid ground contacts, wider left buttress',()=>{
 for(const {mesh:m} of [base,refined,fractured,localized]){
  // Actual front-to-back triangle intersections, not a centerline guess.
  for(const x of [-3.02,-1.03,1.31,3.04])for(const y of [2.023,3.23])assert.equal(rayZ(m,x,y).length,0,'opening obstructed at '+[x,y]);
  for(const [x,y] of [[-6.43,.037],[6.92,.037],[-6.43,-.45],[6.92,-.45],[-2.8,6.6],[.102,6.54],[2.62,6.27]]){
   const z=rayZ(m,x,y);assert.equal(z.length,2,'expected solid rock at '+[x,y]);assert(z[1]-z[0]>.4,'nonzero physical rock thickness');
  }
  let left=0,right=0;for(let x=-9.32;x<0;x+=.19)if(rayZ(m,x,.037).length)left+=.19;for(let x=0;x<9.01;x+=.19)if(rayZ(m,x,.037).length)right+=.19;
  assert(left>4&&right>1.3&&left/right>2,'expected grounded asymmetry');
 }
});
test('erosion changes true vertices but preserves indexed topology, material, transforms and underground cap rings',()=>{
 const p=base.mesh.positions,q=refined.mesh.positions;
 assert.equal(hash(base.mesh.indices),hash(refined.mesh.indices));assert.deepEqual(base.material,refined.material);
 for(const key of ['id','position','rotation','scale'])assert.deepEqual(base[key],refined[key]);
 let sum=0,peak=0;for(let j=0;j<p.length;j+=3){const d=Math.hypot(p[j]-q[j],p[j+1]-q[j+1],p[j+2]-q[j+2]);sum+=d*d;peak=Math.max(peak,d);}
 assert(Math.sqrt(sum/(p.length/3))>.03&&peak<.31);assert.equal(hash(p.subarray(0,128*3)),hash(q.subarray(0,128*3)));assert.equal(hash(p.subarray((p.length/3-130)*3)),hash(q.subarray((q.length/3-130)*3)));
});
test('fractured candidate preserves both frozen previous profiles and indexed shape, roots, material',()=>{
 assert.equal(hash(base.mesh.positions),'1d8065e6f88eee966c182f81f5f3448698afab99a4b365ff0a9c1a8cd45754c0');
 assert.equal(hash(refined.mesh.positions),'926297586af107fb8515f8c0ed0ed74f40e4542e83acb395269086310f8c2d1f');
 assert.equal(hash(fractured.mesh.indices),hash(base.mesh.indices));assert.deepEqual(fractured.material,base.material);
 const p=refined.mesh.positions,q=fractured.mesh.positions;
 assert.equal(hash(p.subarray(0,128*3)),hash(q.subarray(0,128*3)));assert.equal(hash(p.subarray((p.length/3-130)*3)),hash(q.subarray((q.length/3-130)*3)));
 let sum=0,peak=0;for(let j=0;j<p.length;j+=3){const d=Math.hypot(p[j]-q[j],p[j+1]-q[j+1],p[j+2]-q[j+2]);sum+=d*d;peak=Math.max(peak,d);}
 assert(Math.sqrt(sum/(p.length/3))>.03&&peak<.60,'bounded, nontrivial geometry-only fracture');
 assert.equal(hash(fractured.mesh.positions),hash(createSandstoneArch({detail:'fractured'})[0].mesh.positions),'fracture exact replay');
});
test('localized ledges preserve previous profiles and erosion away from seed-selected finite patches',()=>{
 assert.equal(hash(fractured.mesh.positions),'8e23d80e9fb64d645bd8f16c7222a847b3b21ac37d87132b6cd5dc5f649ad04f');
 assert.equal(hash(localized.mesh.indices),hash(refined.mesh.indices));assert.deepEqual(localized.material,refined.material);
 for(const key of ['id','position','rotation','scale'])assert.deepEqual(localized[key],refined[key]);
 const p=refined.mesh.positions,q=localized.mesh.positions,ar=audit(refined.mesh),al=audit(localized.mesh);
 assert.deepEqual(al.lo,ar.lo);assert.deepEqual(al.hi,ar.hi);
 assert.equal(hash(p.subarray(0,128*3)),hash(q.subarray(0,128*3)));assert.equal(hash(p.subarray((p.length/3-130)*3)),hash(q.subarray((q.length/3-130)*3)));
 let moved=0,peak=0,sum=0;for(let j=0;j<p.length;j+=3){const d=Math.hypot(p[j]-q[j],p[j+1]-q[j+1],p[j+2]-q[j+2]);if(d>1e-8)moved++;peak=Math.max(peak,d);sum+=d*d;}
 assert(moved>2000&&moved/(p.length/3)<.10&&peak<.311&&Math.sqrt(sum/(p.length/3))>.03,'bounded local, not global erosion');
 const replay=createSandstoneArch({detail:'localized-ledges'})[0].mesh;
 for(const key of ['positions','normals','indices'])assert.equal(hash(replay[key]),hash(localized.mesh[key]));
});
test('seeded procedural shape is exact on replay and distinct across seeds; invalid options fail closed',()=>{
 const replay=createSandstoneArch({detail:'eroded'})[0].mesh;
 for(const key of ['positions','normals','indices'])assert.equal(hash(replay[key]),hash(refined.mesh[key]));
 const other=createSandstoneArch({seed:8023,detail:'eroded'})[0].mesh;
 assert.notEqual(hash(other.positions),hash(refined.mesh.positions));assert.equal(hash(other.indices),hash(refined.mesh.indices));
 assert.throws(()=>createSandstoneArch({detail:'unknown'}));assert.throws(()=>createSandstoneArch({seed:NaN}));
});
/** Conservative spatial broadphase + SAT for nonincident triangles. Checks
 * these actual static shapes, not arbitrary future seeds or physics. */
function selfIntersectionAudit(m){
 const eps=1e-8,grid=.16,p=m.positions,i=m.indices,ts=[],map=new Map();let pairs=0,contacts=0;
 function overlap(a,b){return a.lo.every((x,j)=>x<=b.hi[j]+eps&&a.hi[j]>=b.lo[j]-eps);}
 function intersect(a,b){
  const A=a.pts,B=b.pts,E=A.map((p,j)=>sub(A[(j+1)%3],p)),F=B.map((p,j)=>sub(B[(j+1)%3],p)),n=cross(E[0],E[1]),m=cross(F[0],F[1]);
  const axes=[n,m,...E.flatMap(e=>F.map(f=>cross(e,f))),...E.map(e=>cross(n,e)),...F.map(f=>cross(m,f))];
  for(const axis of axes){let l=Math.hypot(...axis);if(l<1e-14)continue;const u=A.map(p=>dot(p,axis)),v=B.map(p=>dot(p,axis));if(Math.max(...u)<Math.min(...v)-eps*l||Math.max(...v)<Math.min(...u)-eps*l)return false;}
  return true;
 }
 function cells(t){let result=[];for(let x=Math.floor((t.lo[0]-eps)/grid);x<=Math.floor((t.hi[0]+eps)/grid);x++)for(let y=Math.floor((t.lo[1]-eps)/grid);y<=Math.floor((t.hi[1]+eps)/grid);y++)for(let z=Math.floor((t.lo[2]-eps)/grid);z<=Math.floor((t.hi[2]+eps)/grid);z++)result.push(x+','+y+','+z);return result;}
 for(let k=0;k<i.length;k+=3){
  const ids=Array.from(i.subarray(k,k+3)),pts=ids.map(j=>Array.from(p.subarray(j*3,j*3+3))),lo=pts[0].map((x,j)=>Math.min(x,pts[1][j],pts[2][j])),hi=pts[0].map((x,j)=>Math.max(x,pts[1][j],pts[2][j])),t={ids,pts,lo,hi},near=new Set(),keys=cells(t);
  for(const key of keys)for(const j of map.get(key)??[])near.add(j);
  for(const j of near){const b=ts[j];if(ids.some(q=>b.ids.includes(q))||!overlap(t,b))continue;pairs++;if(intersect(t,b))contacts++;}
  for(const key of keys){let bin=map.get(key);if(!bin){bin=[];map.set(key,bin);}bin.push(ts.length);}
  ts.push(t);
 }
 return {pairs,contacts};
}
test('authored seed has no intersections between nonincident triangles, all relief states',()=>{
 const a=selfIntersectionAudit(base.mesh),b=selfIntersectionAudit(refined.mesh),c=selfIntersectionAudit(fractured.mesh),d=selfIntersectionAudit(localized.mesh);
 assert(a.pairs>25000&&b.pairs>25000&&c.pairs>25000&&d.pairs>25000);assert.equal(a.contacts,0);assert.equal(b.contacts,0);assert.equal(c.contacts,0);assert.equal(d.contacts,0);
 console.log('ARCUS stationary nonincident SAT',a,b,c,d);
});
