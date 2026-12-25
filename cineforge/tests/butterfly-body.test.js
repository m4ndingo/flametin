import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createButterflyBody,butterflyFootContacts,butterflyBodyMaterials} from '../src/butterfly-body.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const eps=1e-6;
function hash(b){const h=createHash('sha256');for(const o of b.objects){h.update(o.part);for(const field of ['positions','normals','indices'])h.update(new Uint8Array(o.mesh[field].buffer,o.mesh[field].byteOffset,o.mesh[field].byteLength));}return h.digest('hex');}
function audit(m){const {positions:p,normals:n,indices:i}=m,e=new Map();let volume=0,minArea=Infinity,back=0;
 for(let j=0;j<i.length;j+=3){const [a,b,c]=i.subarray(j,j+3),x=p.subarray(a*3,a*3+3),y=p.subarray(b*3,b*3+3),z=p.subarray(c*3,c*3+3);
  const u=y.map((t,k)=>t-x[k]),w=z.map((t,k)=>t-x[k]),nn=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
  minArea=Math.min(minArea,Math.hypot(...nn)/2);volume+=(x[0]*(y[1]*z[2]-y[2]*z[1])+x[1]*(y[2]*z[0]-y[0]*z[2])+x[2]*(y[0]*z[1]-y[1]*z[0]))/6;
  for(let k=0;k<3;k++){const a=i[j+k],b=i[j+(k+1)%3],h=Math.min(a,b)+':'+Math.max(a,b),q=e.get(h)||[0,0];q[0]++;q[1]+=a<b?1:-1;e.set(h,q);}
  for(const k of [a,b,c])if(nn.reduce((a,x,j)=>a+x*n[k*3+j],0)<-1e-13)back++;
 }
 return {volume,minArea,back,badEdges:[...e.values()].filter(q=>q[0]!==2||q[1]!==0).length};
}
test('body is deterministic, stable IDs and named anatomy with real mesh data',()=>{
 for(const revision of ['baseline','refined']){
  const a=createButterflyBody({id:'alpha',revision}),b=createButterflyBody({id:'beta',revision});
  assert.equal(hash(a),hash(b));assert.equal(new Set(a.objects.map(o=>o.id)).size,a.objects.length);
  assert.equal(a.objects.filter(o=>o.part.startsWith('antenna-')).length,2);
  assert.equal(a.objects.filter(o=>o.part.startsWith('eye-')).length,2);
  assert.equal(a.objects.filter(o=>o.part.startsWith('leg-')).length,30);
  assert.ok(a.objects.every(o=>o.id.startsWith('alpha-')&&o.mesh.positions.length===o.mesh.normals.length&&o.mesh.positions.every(Number.isFinite)));
 }
});
test('all closed bodies, fur fibers, joints, lenses and tarsi have positive volume, paired oriented edges and zero folded shading corners',()=>{
 for(const revision of ['baseline','refined'])for(const o of createButterflyBody({revision}).objects){
  const q=audit(o.mesh);assert.ok(q.volume>0,o.part);assert.ok(q.minArea>1e-13,o.part);assert.equal(q.badEdges,0,o.part);assert.equal(q.back,0,o.part);
 }
});
test('six toe tips touch prescribed leaf plane without penetration, including adjustable leaf elevations; fixed joints and wing anchors preserved across revisions',()=>{
 for(const fn of [undefined,(x,z)=>-.64+.035*x-.015*z]){
  const a=createButterflyBody({revision:'baseline',footHeight:fn}),b=createButterflyBody({revision:'refined',footHeight:fn});
  assert.deepEqual(a.landmarks,b.landmarks);assert.deepEqual(a.feet,butterflyFootContacts({footHeight:fn}));
  for(const body of [a,b])for(const o of body.objects.filter(o=>o.part.endsWith('-foot'))){
   let min=Infinity,near=false;const p=o.mesh.positions;for(let i=0;i<p.length;i+=3){min=Math.min(min,p[i+1]);if(Math.hypot(p[i]-o.contact[0],p[i+1]-o.contact[1],p[i+2]-o.contact[2])<eps)near=true;}
   assert.ok(near,o.part);assert.ok(min>=o.contact[1]-eps,o.part);
  }
  assert.equal(b.objects.filter(o=>o.part.endsWith('-foot')).length,6);
 }
 assert.throws(()=>butterflyFootContacts({footHeight:()=>NaN}),/leaf function/);
});
test('detail is bounded, refined setae remain actual geometry and GPU packs every input triangle',()=>{
 let last=0;
 for(const revision of ['baseline','refined']){
  const a=createButterflyBody({revision}),tri=a.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0);
  assert.ok(tri>last&&tri<80000);last=tri;assert.equal(buildGpuScene({objects:a.objects}).triangleCount,tri);
  const hairs=a.objects.filter(o=>o.strandCount>0);assert.equal(hairs.length,6);assert.ok(hairs.reduce((n,o)=>n+o.strandCount,0)>(revision==='refined'?1000:300));
  assert.equal(butterflyBodyMaterials.eyes.metallic,0);assert.equal(butterflyBodyMaterials.eyes.kind,'default');
 }
});
import {applyButterflyFaceRefinement} from '../src/butterfly-body-face-v2.js';
test('facial proportions candidate changes only head, existing head setae and eyes; extra forehead fibres closed with no folded corners',()=>{
 const a=createButterflyBody({revision:'refined'}),b=applyButterflyFaceRefinement(a),changed=[];
 assert.deepEqual(a.landmarks,b.landmarks);assert.deepEqual(a.feet,b.feet);
 for(let i=0;i<a.objects.length;i++){const o=a.objects[i],p=b.objects[i];assert.equal(o.id,p.id);assert.equal(o.material,p.material);
 if(o.mesh!==p.mesh)changed.push(o.part);
 else assert.equal(o,p);}
 assert.deepEqual(changed,['head','eye-left','eye-right','head-setae','head-guard-hairs']);
 assert.equal(b.objects.at(-1).part,'head-forehead-setae');assert.equal(b.objects.at(-1).strandCount,200);
 for(const o of b.objects){const q=audit(o.mesh);assert.ok(q.volume>0,o.part);assert.ok(q.minArea>1e-13,o.part);assert.equal(q.badEdges,0,o.part);assert.equal(q.back,0,o.part);}
});
