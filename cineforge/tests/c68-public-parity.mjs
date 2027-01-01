import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
export const bytes=v=>v instanceof ArrayBuffer?Buffer.from(v):Buffer.from(v.buffer,v.byteOffset,v.byteLength);
export const hash=v=>createHash('sha256').update(bytes(v)).digest('hex');
export function assertPackParity(actual,baseline){
  const out={};
  for(const key of ['triangleCount','nodeCount','materialCount','skippedDegenerate','maxDepth','materialFloatStride','materialModel'])assert.equal(actual.scene[key],baseline.scene[key],key);
  for(const [name,a,b] of [
    ['triangles',actual.scene.triangles,baseline.scene.triangles],['nodes',actual.scene.nodes,baseline.scene.nodes],['materials',actual.scene.materials,baseline.scene.materials],
    ['params-f32',actual.params.f32,baseline.params.f32],['params-u32',actual.params.u32,baseline.params.u32],['params-post',actual.params.postF32,baseline.params.postF32],
    ['probe-indices',actual.expected.indices,baseline.expected.indices],['probe-hits',actual.expected.hits,baseline.expected.hits],['escapes',actual.escapes,baseline.escapes]
  ]){
    if(a===null||b===null){assert.equal(a,b,name);out[name]=null;continue;}
    assert.equal(a.byteLength,b.byteLength,name);assert.equal(Buffer.compare(bytes(a),bytes(b)),0,name+' bytes');out[name]={bytes:a.byteLength,sha256:hash(a)};
  }
  assert.equal(actual.params.u32.buffer,actual.params.f32.buffer,'f32/u32 alias preserved');
  assert.equal(actual.expected.expectedHitPixels,baseline.expected.expectedHitPixels);assert.equal(actual.expected.key,baseline.expected.key);
  assert.equal(actual.compactProbeBytes,baseline.compactProbeBytes);
  return out;
}
