import test from 'node:test';
import assert from 'node:assert/strict';
import {roundedBox,rock,terrain} from '../src/geometry.js';
import {vec3Cross,vec3Sub,vec3Dot,vec3Length} from '../src/math.js';

function inspect(m,closed=true){
  assert(m.positions instanceof Float32Array);
  assert(m.normals instanceof Float32Array);
  assert(m.indices instanceof Uint32Array);
  assert.equal(m.positions.length,m.normals.length);
  for(let i=0;i<m.normals.length;i+=3)assert(Math.abs(vec3Length(m.normals.subarray(i,i+3))-1)<1e-5);
  const edges=new Map();
  for(let k=0;k<m.indices.length;k+=3){
    const ids=Array.from(m.indices.subarray(k,k+3));
    const [a,b,c]=ids.map(i=>i*3);
    const face=vec3Cross(vec3Sub(m.positions.subarray(b,b+3),m.positions.subarray(a,a+3)),vec3Sub(m.positions.subarray(c,c+3),m.positions.subarray(a,a+3)));
    assert(vec3Length(face)>1e-9,'nondegenerate triangle');
    assert(vec3Dot(face,m.normals.subarray(a,a+3))>=-1e-7,'outward winding');
    for(let i=0;i<3;i++){const key=[ids[i],ids[(i+1)%3]].sort((a,b)=>a-b).join(',');edges.set(key,(edges.get(key)??0)+1);}
  }
  if(closed)assert([...edges.values()].every(n=>n===2),'watertight indexed topology');
}

test('roundedBox exact bounds, welded edges, smooth unit normals and outward winding',()=>{
  const sizes=[2,1,3], m=roundedBox(...sizes,.2,4);
  inspect(m);
  for(let axis=0;axis<3;axis++){
    let vals=Array.from(m.positions).filter((_,i)=>i%3===axis);
    assert(Math.abs(Math.max(...vals)-sizes[axis]/2)<1e-6);
    assert(Math.abs(Math.min(...vals)+sizes[axis]/2)<1e-6);
  }
  assert(m.normals.some(v=>Math.abs(v)>0.1&&Math.abs(v)<0.9),'smooth diagonal bevel normal');
});
test('roundedBox supports maximum bevel including welded sphere',()=>{
  inspect(roundedBox(1,2,3,.5,3));
  inspect(roundedBox(2,2,2,1,3));
  assert.throws(()=>roundedBox(1,1,1,.6,3));
  assert.throws(()=>roundedBox(1,1,1,-.1,3));
});
test('rock is deterministic, seed-sensitive and watertight',()=>{
  const a=rock(4,4),b=rock(4,4),c=rock(5,4);
  inspect(a);inspect(c);
  assert.deepEqual(a,b);assert.notDeepEqual(a.positions,c.positions);
});
test('terrain height is seed-dependent and bounded; top-facing triangles',()=>{
  const m=terrain(10,12,10,{amplitude:2,seed:55});
  inspect(m,false);
  assert.deepEqual(m,terrain(10,12,10,{amplitude:2,seed:55}));
  assert.notDeepEqual(m.positions,terrain(10,12,10,{amplitude:2,seed:56}).positions);
  for(let i=1;i<m.positions.length;i+=3)assert(Math.abs(m.positions[i])<=2.00001);
});
