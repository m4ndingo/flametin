import test from 'node:test';import assert from 'node:assert/strict';
import {createButterflyBody} from '../src/butterfly-body.js';
import {applyButterflyFaceRefinement} from '../src/butterfly-body-face-v2.js';
import {applyButterflyAntennaRefinement} from '../src/butterfly-antenna-v2.js';
import {mat4LookAt,mat4Perspective,mat4Multiply,mat4TransformPoint} from '../src/math.js';
import {buildGpuScene} from '../src/gpu-scene.js';
function audit(m){const {positions:p,normals:n,indices:i}=m,e=new Map();let volume=0,minArea=Infinity,back=0;
 for(let j=0;j<i.length;j+=3){const [a,b,c]=i.subarray(j,j+3),x=p.subarray(a*3,a*3+3),y=p.subarray(b*3,b*3+3),z=p.subarray(c*3,c*3+3);
  const u=y.map((t,k)=>t-x[k]),w=z.map((t,k)=>t-x[k]),nn=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]];
  minArea=Math.min(minArea,Math.hypot(...nn)/2);volume+=(x[0]*(y[1]*z[2]-y[2]*z[1])+x[1]*(y[2]*z[0]-y[0]*z[2])+x[2]*(y[0]*z[1]-y[1]*z[0]))/6;
  for(let k=0;k<3;k++){const a=i[j+k],b=i[j+(k+1)%3],h=Math.min(a,b)+':'+Math.max(a,b),q=e.get(h)||[0,0];q[0]++;q[1]+=a<b?1:-1;e.set(h,q);}
  for(const k of [a,b,c])if(nn.reduce((a,x,j)=>a+x*n[k*3+j],0)<-1e-13)back++;
 }
 return {volume,minArea,back,badEdges:[...e.values()].filter(q=>q[0]!==2||q[1]!==0).length};
}
test('all raised poses preserve attachment roots, material, transforms and every unrelated object, body/contact metadata unchanged',()=>{
 const a=applyButterflyFaceRefinement(createButterflyBody());
 for(const pose of ['raised','tall','arched']){
  const b=applyButterflyAntennaRefinement(a,{pose});assert.deepEqual(a.landmarks,b.landmarks);assert.deepEqual(a.feet,b.feet);
  const changed=[];for(let i=0;i<a.objects.length;i++){const o=a.objects[i],p=b.objects[i];if(o!==p){changed.push(o.part);assert.equal(o.id,p.id);assert.equal(o.material,p.material);assert.equal(o.position,p.position);assert.equal(o.rotation,p.rotation);assert.equal(o.scale,p.scale);assert.deepEqual(o.mesh.positions.subarray(0,3),p.mesh.positions.subarray(0,3));}}
  assert.deepEqual(changed,['antenna-left','antenna-right']);assert.equal(b.objects.length,a.objects.length);
  assert.ok(b.antennaLandmarks.every(x=>x.maxRadius<.03&&x.length>1.1&&x.length<1.7));assert.strictEqual(applyButterflyAntennaRefinement(a,{pose}),b);
 }
});
test('all antenna candidates closed oriented nondegenerate manifolds, no backward normals, GPU retains every triangle',()=>{
 const a=createButterflyBody(),t=a.objects.filter(x=>x.part.startsWith('antenna-'));
 for(const pose of ['raised','tall','arched']){
  const b=applyButterflyAntennaRefinement(a,{pose});const o=b.objects.filter(x=>x.part.startsWith('antenna-'));
  for(const x of o){const q=audit(x.mesh);assert.ok(q.volume>0);assert.ok(q.minArea>1e-13);assert.equal(q.badEdges,0);assert.equal(q.back,0);}
  assert.equal(buildGpuScene({objects:o}).triangleCount,o.reduce((n,x)=>n+x.mesh.indices.length/3,0));
 }
});
test('tips project visibly higher in the same authored macro view, shafts rise smoothly without reversing height',()=>{
 const mat=mat4Multiply(mat4Perspective(34*Math.PI/180,640/360,.035,90),mat4LookAt([.55,3.8,-5.7],[0,.49,0]));
 const projectY=p=>(1-mat4TransformPoint(mat,p)[1])*180;
 const a=createButterflyBody(),b=applyButterflyAntennaRefinement(a,{pose:'tall'});
 for(const v of b.antennaLandmarks){const old=a.objects.find(o=>o.id===v.id).mesh.positions,oldTip=Array.from(old.subarray(old.length-3));assert.ok(projectY(oldTip)-projectY(v.tip)>105); assert.ok(v.path.every((p,i)=>i===0||p[1]>v.path[i-1][1]));}
 assert.throws(()=>applyButterflyAntennaRefinement(a,{pose:'invalid'}),/pose/);
});
