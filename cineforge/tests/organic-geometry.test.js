import test from 'node:test';
import assert from 'node:assert/strict';
import {appendLeaf,leafMesh,appendFernFrond} from '../src/organic-geometry.js';
import {mesh} from '../src/geometry.js';
import {vec3Cross as cross,vec3Sub as sub,vec3Dot as dot} from '../src/math.js';
const verify=m=>{
  for(let i=0;i<m.indices.length;i+=3){
    const [a,b,c]=m.indices.slice(i,i+3).map(v=>v*3);
    const v=k=>m.positions.subarray(k,k+3);
    const g=cross(sub(v(b),v(a)),sub(v(c),v(a)));
    assert.ok(Math.hypot(...g)>1e-10);
    for(const k of [a,b,c])assert.ok(dot(g,m.normals.subarray(k,k+3))>0,'winding agrees with vertex normal');
  }
  for(let i=0;i<m.normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...m.normals.subarray(i,i+3))-1)<1e-6);
};
test('leaf segments are indexed, pointed tips and curved profile with no degenerates',()=>{
  for(let segments=2;segments<=12;segments++){
    const m=leafMesh([0,0,0],[1,0,0],2,.4,{segments,seed:42});
    assert.equal(m.indices.length/3,4*(segments-1));assert.equal(m.positions.length/3,2+3*(segments-1));
    verify(m);
    for(let i=0;i<m.normals.length;i+=3)assert.ok(m.normals[i+1]>0);
    assert.deepEqual(Array.from(m.positions.subarray(0,3)),[0,0,0]);
    assert.ok(m.positions.some((n,i)=>i%3===1&&n>0));
  }
});
test('batch append respects existing index offsets and deterministic seeds',()=>{
  const b={p:[],i:[]}, c={p:[],i:[]};
  for(const a of [b,c]){
    appendLeaf(a,[0,0,0],[0,1,0],.5,.1,{segments:4,seed:11});
    appendLeaf(a,[4,1,2],[-1,.3,1],.3,.09,{segments:5,seed:51});
  }
  assert.deepEqual(b,c);
  assert.ok(b.i.slice(36).every(n=>n>=11));
  verify(mesh(b.p,b.i));
  assert.throws(()=>appendLeaf(b,[1,2,3],[0,0,0],1,.3),/orientation/);
  assert.throws(()=>appendLeaf(b,[0,0,0],[1,0,0],1,.3,{segments:1}),/segments/);
});
test('fern pairs are curved and tapered, scalable by LOD, rachis follows arch',()=>{
  for(const segments of [2,3,5]){
    const b={p:[],i:[]};
    const {rachis}=appendFernFrond(b,[0,0,0],[1,0,0],1.2,{pairs:6,segments,seed:8});
    assert.equal(rachis.length,8);
    assert.ok(rachis[3][1]>.3);
    assert.equal(b.i.length/3,13*4*(segments-1));
    verify(mesh(b.p,b.i));
  }
});
