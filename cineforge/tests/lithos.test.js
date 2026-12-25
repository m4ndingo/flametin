import test from 'node:test';
import assert from 'node:assert/strict';
import {createDryStone,createStoneSurfaceSampler} from '../src/lithos-geometry.js';
import {film,baselineFilm,lithosEvidence,createLithosDiagnostic} from '../examples/research-lithos.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {diagnosticMetadata} from '../examples/lithos-elements-diagnostic.js';
function assertClosed(m){
 const edge=new Map();for(let i=0;i<m.indices.length;i+=3){const q=Array.from(m.indices.subarray(i,i+3));for(let k=0;k<3;k++){const a=q[k],b=q[(k+1)%3],id=Math.min(a,b)+':'+Math.max(a,b);edge.set(id,(edge.get(id)??0)+1);}}
 assert.ok([...edge.values()].every(n=>n===2));assert.ok(m.positions.every(Number.isFinite));assert.ok(m.normals.every(Number.isFinite));
}
test('seeded stone geometry is welded, closed and repeatable; refinement actually increases geometric sampling',()=>{for(const r of ['baseline','refined']){const a=createDryStone({seed:722,size:[1.3,.51,.73],revision:r}),b=createDryStone({seed:722,size:[1.3,.51,.73],revision:r});assertClosed(a);assert.deepEqual(a,b);assert.equal(a.indices.length/3,r==='baseline'?768:5808);const s=createStoneSurfaceSampler([{mesh:a,position:[0,0,0]}]);assert.ok(s(0,0)?.position[2]>.2);assert.equal(s(20,20),null);}});
test('scene A/B differs only actual 39 stone meshes, same camera/light/materials and all attached moss/soil',()=>{for(const t of [0,4,10]){const {objects:a,...p}=baselineFilm.frame(t),{objects:b,...q}=film.frame(t);assert.deepEqual(p,q);assert.equal(a.length,b.length);let changed=0;for(let i=0;i<a.length;i++){if(a[i].id.startsWith('lithos-stone-')){changed++;const {mesh:ma,...m}=a[i],{mesh:mb,...n}=b[i];assert.deepEqual(m,n);assert.notEqual(ma.indices.length,mb.indices.length);assertClosed(ma);assertClosed(mb);}else assert.equal(a[i],b[i]);}assert.equal(changed,39);}});
test('pack actual both meshes, no discarded triangles; neutral stone and wall differ, moss and ground unchanged',()=>{const a=buildGpuScene(baselineFilm.frame(4)),b=buildGpuScene(film.frame(4));for(const [f,p] of [[baselineFilm,a],[film,b]])assert.equal(p.triangleCount,f.frame(4).objects.reduce((n,o)=>n+o.mesh.indices.length/3,0));assert.equal(b.triangleCount-a.triangleCount,39*(5808-768));const d=diagnosticMetadata();assert.deepEqual(d.map(x=>x.sceneBounds.before.geometry_sha256===x.sceneBounds.after.geometry_sha256),[false,false,true,true]);});
