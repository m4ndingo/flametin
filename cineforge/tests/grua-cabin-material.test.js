import test from 'node:test';
import assert from 'node:assert/strict';
import {film as active} from '../examples/research-grua-active.js';
import {film,films,repaintCabin} from '../examples/research-grua-cabin-material.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {createProjectCatalog} from '../src/project-catalog.js';
test('cabin repaint is strictly scoped to material only, all three camera poses preserved',()=>{
 for(const t of [4,9,13]){const a=active.frame(t),b=film.frame(t),ra=repaintCabin(a);assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.sun,b.sun);assert.deepEqual(a.environment,b.environment);assert.deepEqual(a.shadowTarget,b.shadowTarget);assert.equal(a.shadowRadius,b.shadowRadius);assert.equal(a.objects.length,b.objects.length);
 let changed=0;for(let i=0;i<a.objects.length;i++){const o=a.objects[i],p=b.objects[i],q=ra.objects[i];if(o.groupId!=='crane-cabin'){assert.strictEqual(o,q);assert.strictEqual(o,p);continue;}changed++;assert.deepEqual({...o,material:null},{...p,material:null});assert.strictEqual(o.mesh,p.mesh);assert.notDeepEqual(o.material,p.material);assert((p.material.emissive??0)===0);assert(['steel','default'].includes(p.material.kind));assert(p.material.metallic<=.11);assert(p.material.grain<.10);}assert.equal(changed,266);}
 assert.deepEqual(active.inventory,film.inventory);
});
test('actual packed BVH and triangle geometry are identical; no hidden geometry/material phase edits',()=>{
 const a=buildGpuScene(active.frame(4)),b=buildGpuScene(film.frame(4));assert.equal(a.triangleCount,b.triangleCount);assert.equal(a.nodeCount,b.nodeCount);assert.deepEqual(new Uint8Array(a.nodes),new Uint8Array(b.nodes));assert.equal(a.triangles.length,b.triangles.length);
 for(let i=0;i<a.triangles.length;i++)if(i%24!==3)assert.equal(a.triangles[i],b.triangles[i]);assert(a.materials.length>0&&b.materials.length>0);
});
test('panel, frame, window and corrugation finish families physically distinct, bounded variation, no fake glazing',()=>{
 const a=film.frame(4).objects.filter(o=>o.groupId==='crane-cabin'),find=id=>a.find(o=>o.part===id).material,panel=find('housing'),glass=find('back-window-glass'),frame=find('back-window-frame');assert(panel.color.every((c,i)=>c>frame.color[i]));assert(frame.color.every((c,i)=>c>glass.color[i]));assert(glass.roughness<frame.roughness);assert(frame.roughness<panel.roughness);assert(a.filter(o=>o.part.startsWith('corrugation-')).every(o=>o.material.color.every((x,k)=>Math.abs(x-panel.color[k])<=.045)));
 const byCol=new Map();for(const o of a.filter(o=>o.part.startsWith('corrugation-'))){const col=o.part.replace(/-(lo|hi)$/,'');if(byCol.has(col))assert.deepEqual(byCol.get(col),o.material);else byCol.set(col,o.material);}
 assert(new Set(a.filter(o=>o.part.startsWith('corrugation-')).map(o=>JSON.stringify(o.material))).size<=5);
});
test('matched close-up specimen and lazy-load path use actual cabin geometry',async()=>{
 const a=films[1].frame(0),b=films[2].frame(0);assert.deepEqual(a.camera,b.camera);assert.deepEqual(a.sun,b.sun);assert.deepEqual(a.environment,b.environment);assert(a.objects.length===266&&a.objects.every(o=>o.groupId==='crane-cabin'));assert(a.objects.every((o,i)=>o.mesh===b.objects[i].mesh));
 const cat=createProjectCatalog(),r=await cat.fromQuery(new URLSearchParams('module=research-grua-cabin-material.js&film=grua-cabin-material&t=4'));assert.equal(r.warning,null);assert.equal(r.film.id,film.id);assert.equal(r.time,4);assert.match(cat.link('./gpu.html',r.film,r.time),/module=research-grua-cabin-material.js/);
});
