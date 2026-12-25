import test from 'node:test';
import assert from 'node:assert/strict';
import {parametric,lathe} from '../src/geometry.js';
import {vec3Cross,vec3Sub,vec3Dot,vec3Length} from '../src/math.js';
import {films} from '../examples/films.js';
import {buildGpuScene} from '../src/gpu-scene.js';

function inspect(m,welded=false){
  const edges=new Map();let mismatch=0;
  for(let i=0;i<m.indices.length;i+=3){
    const ids=Array.from(m.indices.subarray(i,i+3)),p=ids.map(j=>m.positions.subarray(3*j,3*j+3));
    const face=vec3Cross(vec3Sub(p[1],p[0]),vec3Sub(p[2],p[0])),len=vec3Length(face);
    assert(len>1e-8,'degenerate triangle');if(vec3Dot(face,m.normals.subarray(ids[0]*3,ids[0]*3+3))/len<-.1)mismatch++;
    if(welded)for(let k=0;k<3;k++){
      const key=[ids[k],ids[(k+1)%3]].sort((a,b)=>a-b).join(',');
      edges.set(key,(edges.get(key)??0)+1);
    }
  }
  if(welded)assert([...edges.values()].every(n=>n===2),'welded mesh has a missing or overlapping seam');
  return mismatch;
}
test('lathe capped profiles do not emit collapsed pole triangles',()=>{
  const shape=lathe([[0,-.5],[.985,-.5],[1,-.38],[1,.38],[.985,.5],[0,.5]],128);
  assert.equal(shape.indices.length/3,1024);assert.equal(inspect(shape),0);
});
test('parametric wraps weld seams and true poles without collapsed triangles',()=>{
  const s=parametric((u,v)=>{const a=-Math.PI*2*u,b=Math.PI*(v-.5);return [Math.cos(b)*Math.cos(a),Math.sin(b),Math.cos(b)*Math.sin(a)]},32,16,{wrapU:true,poleVStart:true,poleVEnd:true});
  assert.equal(s.indices.length/3,960);assert.equal(inspect(s,true),0);
  const t=parametric((u,v)=>{const a=-Math.PI*2*u,b=Math.PI*2*v,r=1+.2*Math.cos(b);return [r*Math.cos(a),.2*Math.sin(b),r*Math.sin(a)]},32,12,{wrapU:true,wrapV:true});
  assert.equal(inspect(t,true),0);
  assert.throws(()=>parametric((u,v)=>[u,v,0],4,4,{wrapU:true}),/seam/);
});
test('ALTA heightfield and mesa smooth normals do not recreate triangle artifacts',()=>{
  const f=films.find(f=>f.id==='alta').frame(2.8);
  const cliffs=f.objects.filter(o=>o.material.kind==='weathered-rock'&&o.mesh.indices.length/3>=10000);
  assert.equal(cliffs.length,5,'four mesae plus continuous heightfield');
  for(const o of cliffs){
    const m=o.mesh,n=inspect(m);
    // Previous broken terrain had 1225 opposite normals; fixed is 2,
    // and welded mesae now zero. Allow a very small tolerance for future edits.
    assert(n/(m.indices.length/3)<.0001,'cliff has visible normal discontinuities');
  }
});
test('all supplied films pack without any discarded degenerate GPU triangles',()=>{
  for(const f of films){
    const frame=f.frame(2.8),s=buildGpuScene(frame);
    assert.equal(s.skippedDegenerate,0,f.id+' degenerate triangles');
    assert.equal(s.triangleCount,frame.objects.filter(o=>o.visible!==false).reduce((n,o)=>n+o.mesh.indices.length/3,0));
  }
});
