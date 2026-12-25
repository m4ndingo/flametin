import test from 'node:test';
import assert from 'node:assert/strict';
import {film as base} from '../examples/research-grua-pavement-active.js';
import {films,isConcreteWall,MATCH_SKY_INDIRECT} from '../examples/research-grua-wall-fill.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
const [mat,env,both]=films;
function compare(a,b,wall,sky){
 const {objects:A,environment:ea,...fa}=a,{objects:B,environment:eb,...fb}=b;assert.deepEqual(fa,fb);assert.equal(A.length,B.length);assert.deepEqual(eb,sky?{...ea,ambient:MATCH_SKY_INDIRECT}:ea);
 let hits=0;for(let i=0;i<A.length;i++){const o=A[i],p=B[i];if(wall&&isConcreteWall(o)){hits++;assert.equal(o.mesh,p.mesh);const {material:m,...o0}=o,{material:n,...p0}=p;assert.deepEqual(o0,p0);const {color:c1,...m0}=m,{color:c2,...n0}=n;assert.deepEqual(m0,n0);assert.notDeepEqual(c1,c2);assert.ok(c2.every(v=>Number.isFinite(v)&&v>.45&&v<.60));}else assert.deepEqual(o,p);}
 assert.equal(hits,wall?146:0);
}
test('isolated wall albedo and environment radiance controls retain exact geometry, camera, light, exposure and stains',()=>{for(const t of [.67754,4,9,14]){compare(base.frame(t),mat.frame(t),true,false);compare(base.frame(t),env.frame(t),false,true);compare(base.frame(t),both.frame(t),true,true);}});
test('GPU entry point packs same geometry and BVH, only ambient uniform and wall diffuse RGB are changed',()=>{
 const t=.67754,frame=base.frame(t),baseline=buildGpuScene(frame),altered=buildGpuScene(both.frame(t));
 assert.equal(Buffer.compare(Buffer.from(baseline.nodes),Buffer.from(altered.nodes)),0);assert.equal(Buffer.compare(Buffer.from(baseline.triangles.buffer,baseline.triangles.byteOffset,baseline.triangles.byteLength),Buffer.from(altered.triangles.buffer,altered.triangles.byteOffset,altered.triangles.byteLength)),0);
 let materialChanges=0;for(let i=0;i<baseline.materials.length;i++)if(baseline.materials[i]!==altered.materials[i]){assert.ok(i%8<3);materialChanges++;}assert.equal(materialChanges,12);
 const p=packGpuParams(frame,854,480,baseline.nodeCount).f32,q=packGpuParams(both.frame(t),854,480,altered.nodeCount).f32;
 for(let i=0;i<p.length;i++)if(i!==40)assert.ok(Object.is(p[i],q[i]),'unexpected uniform '+i);
 assert.ok(Math.abs(p[40]-.551)<1e-6);assert.ok(Math.abs(q[40]-1)<1e-6);
});
import {films as close} from '../examples/research-grua-wall-diagnostic.js';
test('isolated wall shows exact specimen and same neutral camera, lighting and runoff surfaces',()=>{compare(close[0].frame(.67754),close[1].frame(.67754),true,false);});
