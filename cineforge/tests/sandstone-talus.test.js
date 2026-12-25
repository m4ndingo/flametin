import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createSandstoneTalus} from '../src/sandstone-talus.js';
import {inspectArcus} from '../examples/arcus-scene.js';
const {arch,terrain}=inspectArcus('eroded');
const params={archObjects:arch,terrain,seed:8229};
const hash=a=>createHash('sha256').update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest('hex');
const original=()=>[...arch,...terrain.objects].map(o=>[o.id,hash(o.mesh.positions),hash(o.mesh.normals),hash(o.mesh.indices),JSON.stringify(o.material),o.position,o.rotation,o.scale]);
const frozen=JSON.stringify(original()),talus=createSandstoneTalus(params);
function audit(m){
 const {positions:p,indices:i}=m,edges=new Map(),vertices=p.length/3,faces=i.length/3;
 let volume=0,degenerate=0;const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity],P=j=>p.subarray(3*j,3*j+3);
 for(let k=0;k<p.length;k+=3)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],p[k+j]);hi[j]=Math.max(hi[j],p[k+j]);}
 for(let k=0;k<i.length;k+=3){const a=P(i[k]),b=P(i[k+1]),c=P(i[k+2]),v=cross(sub(b,a),sub(c,a)),l=Math.hypot(...v);if(l<1e-10)degenerate++;volume+=dot(a,cross(b,c))/6;for(let j=0;j<3;j++){const x=i[k+j],y=i[k+(j+1)%3],key=Math.min(x,y)*vertices+Math.max(x,y),e=edges.get(key)??[0,0];e[0]++;e[1]+=x<y?1:-1;edges.set(key,e);}}
 return{lo,hi,faces,volume,degenerate,closed:[...edges.values()].every(e=>e[0]===2&&e[1]===0),euler:vertices-edges.size+faces};
}
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),sub=(a,b)=>Array.from(a,(x,i)=>x-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
test('talus is an opt-in deterministic bounded pair of asymmetrical closed aprons and low chips, source unchanged',()=>{
 assert.equal(talus.length,34);assert.equal(new Set(talus.map(o=>o.id)).size,talus.length);
 assert.equal(JSON.stringify(original()),frozen);
 const replay=createSandstoneTalus(params);assert.equal(replay.length,talus.length);
 for(let i=0;i<talus.length;i++){assert.equal(replay[i].id,talus[i].id);for(const k of ['positions','normals','indices'])assert.equal(hash(replay[i].mesh[k]),hash(talus[i].mesh[k]));assert.deepEqual(replay[i].material,talus[i].material);}
 const a=talus.map(o=>audit(o.mesh));assert(a.every(q=>q.closed&&q.euler===2&&q.degenerate===0&&q.volume>0));assert(a.reduce((n,q)=>n+q.faces,0)<15000);
 assert(a[0].volume>a[1].volume*4);assert(a[0].hi[1]>a[1].hi[1]*1.7);
 assert(a.every(q=>q.hi[1]<1.15),'new rocks do not block upper aperture');
 const diff=createSandstoneTalus({...params,seed:144});assert.notEqual(hash(diff[0].mesh.positions),hash(talus[0].mesh.positions));
 console.log('ARCUS talus geometry',{objects:talus.length,triangles:a.reduce((n,q)=>n+q.faces,0),left:a[0],right:a[1]});
});
test('all closed pieces are seated in the actual triangulated ground with low exposed surfaces',()=>{
 for(const o of talus){let lo=Infinity,hi=-Infinity;const p=o.mesh.positions;for(let k=0;k<p.length;k+=3){const d=p[k+1]-terrain.height(p[k],p[k+2]);lo=Math.min(lo,d);hi=Math.max(hi,d);}
  assert(lo<-.001&&lo>-.04&&hi>.02,o.id+' support '+[lo,hi]);
 }
});
/** Conservative spatial broadphase and triangle SAT of actual stationary
 * meshes; ignores incident pairs only when testing the same welded object. */
function checkSAT(objects){
 const size=.16,eps=1e-8,grid=new Map(),tris=[],stats={pairs:0,apronHero:0,unintended:[],maxHeroContactY:-Infinity,minHeroContactY:Infinity};
 function overlap(a,b){return a.lo.every((x,j)=>x<=b.hi[j]+eps&&a.hi[j]>=b.lo[j]-eps);}
 function intersect(a,b){
  const A=a.pts,B=b.pts,E=A.map((p,j)=>sub(A[(j+1)%3],p)),F=B.map((p,j)=>sub(B[(j+1)%3],p)),n=cross(E[0],E[1]),m=cross(F[0],F[1]);
  const axes=[n,m,...E.flatMap(e=>F.map(f=>cross(e,f))),...E.map(e=>cross(n,e)),...F.map(f=>cross(m,f))];
  for(const axis of axes){const l=Math.hypot(...axis);if(l<1e-14)continue;const u=A.map(p=>dot(p,axis)),v=B.map(p=>dot(p,axis));if(Math.max(...u)<Math.min(...v)-eps*l||Math.max(...v)<Math.min(...u)-eps*l)return false;}return true;
 }
 function cells(t){let a=[];for(let x=Math.floor((t.lo[0]-eps)/size);x<=Math.floor((t.hi[0]+eps)/size);x++)for(let y=Math.floor((t.lo[1]-eps)/size);y<=Math.floor((t.hi[1]+eps)/size);y++)for(let z=Math.floor((t.lo[2]-eps)/size);z<=Math.floor((t.hi[2]+eps)/size);z++)a.push(x+','+y+','+z);return a;}
 for(const [objectIndex,o] of objects.entries()){
  const m=o.mesh,p=m.positions,i=m.indices;
  for(let k=0;k<i.length;k+=3){
   const ids=Array.from(i.subarray(k,k+3)),pts=ids.map(j=>Array.from(p.subarray(j*3,j*3+3))),lo=pts[0].map((x,j)=>Math.min(x,pts[1][j],pts[2][j])),hi=pts[0].map((x,j)=>Math.max(x,pts[1][j],pts[2][j]));
   // The authored talus is confined below 1.15, so distant/upper triangles
   // cannot intersect it. Do not compare original scene meshes to one another.
   if(lo[1]>1.15||hi[1]<-.04||lo[0]>11||hi[0]<-12||lo[2]>5||hi[2]<-5)continue;
   const t={ids,pts,lo,hi,objectIndex,part:o.part,id:o.id,new:o.groupId==='sandstone-talus'},near=new Set(),keys=cells(t);
   for(const key of keys)for(const j of grid.get(key)??[])near.add(j);
   for(const j of near){
    const b=tris[j];if(!t.new&&!b.new||t.objectIndex===b.objectIndex&&ids.some(q=>b.ids.includes(q))||!overlap(t,b))continue;
    stats.pairs++;if(!intersect(t,b))continue;
    const seam=(t.part==='eroded-basal-rock-apron'&&b.part==='continuous-eroded-natural-arch')||(b.part==='eroded-basal-rock-apron'&&t.part==='continuous-eroded-natural-arch');
    if(seam){stats.apronHero++;stats.maxHeroContactY=Math.max(stats.maxHeroContactY,Math.min(t.hi[1],b.hi[1]));stats.minHeroContactY=Math.min(stats.minHeroContactY,Math.max(t.lo[1],b.lo[1]));}
    else stats.unintended.push([t.id,b.id]);
   }
   for(const key of keys){let bin=grid.get(key);if(!bin){bin=[];grid.set(key,bin);}bin.push(tris.length);}tris.push(t);
  }
 }
 return stats;
}
test('only the intended low apron seams intersect original arch; zero loose-chip overlaps and self intersections',()=>{
 const r=checkSAT([...arch,...terrain.stones,...talus]);
 console.log('ARCUS talus stationary SAT',r);
 assert(r.pairs>1000&&r.apronHero>0);assert(r.maxHeroContactY<1.15);assert.equal(r.unintended.length,0);
});
test('reject invalid talus inputs rather than silently floating geometry',()=>{
 assert.throws(()=>createSandstoneTalus({}));assert.throws(()=>createSandstoneTalus({...params,seed:NaN}));
});

test('localized-ledges combination can reseat actual opt-in talus with no loose overlaps or unexpected intersections',()=>{
 const local=inspectArcus('localized-ledges');
 assert.equal(local.terrain,terrain);
 const combined=createSandstoneTalus({archObjects:local.arch,terrain,seed:8229}),a=combined.map(o=>audit(o.mesh));
 assert.equal(combined.length,34);assert(a.every(q=>q.closed&&q.euler===2&&q.degenerate===0&&q.volume>0&&q.hi[1]<1.15));
 assert(a.reduce((n,q)=>n+q.faces,0)<15000);
 let minClearance=Infinity,maxClearance=-Infinity;
 for(const o of combined){let lo=Infinity,hi=-Infinity;const p=o.mesh.positions;for(let k=0;k<p.length;k+=3){const d=p[k+1]-terrain.height(p[k],p[k+2]);lo=Math.min(lo,d);hi=Math.max(hi,d);}
  assert(lo<-.001&&lo>-.04&&hi>.02,o.id+' support '+[lo,hi]);minClearance=Math.min(minClearance,lo);maxClearance=Math.max(maxClearance,hi);
 }
 const r=checkSAT([...local.arch,...terrain.stones,...combined]);
 assert(r.pairs>1000&&r.apronHero>0);assert(r.maxHeroContactY<1.15);assert.equal(r.unintended.length,0);
 const sameMeshes=combined.every((o,k)=>['positions','indices','normals'].every(key=>hash(o.mesh[key])===hash(talus[k].mesh[key])));
 console.log('ARCUS talus combined localized ledges',{objects:combined.length,triangles:a.reduce((n,q)=>n+q.faces,0),left:a[0],right:a[1],sameMeshes,minClearance,maxClearance,...r});
});
