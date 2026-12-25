import {test} from 'node:test';
import assert from 'node:assert/strict';
import {film as base} from '../examples/research-horologium-active.js';
import {film as candidate} from '../examples/research-horologium-bed-bridge.js';
test('isolated bed + bridge integration changes only the two mesh objects, exact existing transforms',()=>{
 let a=base.frame(4),b=candidate.frame(4);let changed=[];
 let {objects:ao,...ac}=a,{objects:bo,...bc}=b;assert.deepEqual(ac,bc);assert.equal(ao.length,bo.length);
 for(let j=0;j<ao.length;j++){let o=ao[j],p=bo[j];if(['horologium-base-drilled-mainplate','horologium-bridge-upper-joined-plate'].includes(o.id)){changed.push(o.id);assert.notDeepEqual(o.mesh,p.mesh);assert.deepEqual({...p,mesh:o.mesh},o)}else assert.deepEqual(p,o)}assert.equal(changed.length,2);
});
import {film as active} from '../examples/research-horologium-v2-active.js';
test('v2 assembly keeps geometry from bed/bridge, five ruby tints and 11 scoped brush surfaces',()=>{
 let a=candidate.frame(4),b=active.frame(4);let jewels=0,brushed=0;
 let {objects:ao,...ac}=a,{objects:bo,...bc}=b;assert.deepEqual(ac,bc);assert.equal(ao.length,bo.length);
 for(let j=0;j<ao.length;j++){let o=ao[j],p=bo[j];if(p.material.kind==='brushed-metal'){brushed++; assert.strictEqual(o.mesh.positions,p.mesh.positions);assert.strictEqual(o.mesh.indices,p.mesh.indices);assert.strictEqual(o.mesh.normals,p.mesh.normals); assert.ok(p.mesh.surfacePhase.every(Number.isFinite)); assert.deepEqual({...p,mesh:o.mesh,material:o.material},o);}else if(o.id?.startsWith('h-balance-')&&o.part?.endsWith('-jewel')){jewels++;assert.deepEqual(p.material.color,[.20,.008,.043]);assert.deepEqual({...p,material:o.material},o);}else assert.deepEqual(p,o)}assert.equal(jewels,5);assert.equal(brushed,11);
});
import {createProjectParameters,updateProjectParameter,setParameterMode,applyProjectParameters,commitParameterBase,exportProjectParameters,importProjectParameters} from '../src/project-parameters.js';
test('new anisotropic material responds to existing A/B grain and roughness controls; A/reset and commit preserve the intended frame',()=>{
 const f=active.frame(4),state=createProjectParameters('horologium');assert.strictEqual(applyProjectParameters(f,state),f);assert.strictEqual(applyProjectParameters(f,setParameterMode(state,'B')),f);
 let b=updateProjectParameter(updateProjectParameter(state,'grain',-.1),'roughness',.15);let g=applyProjectParameters(f,b);let ix=f.objects.findIndex(o=>o.material.kind==='brushed-metal'&&o.material.grain>=.1);assert.ok(ix>=0);assert.equal(g.objects[ix].material.kind,'brushed-metal');assert.ok(g.objects[ix].material.grain<f.objects[ix].material.grain);assert.ok(g.objects[ix].material.roughness>f.objects[ix].material.roughness);assert.strictEqual(g.objects[ix].mesh,f.objects[ix].mesh);assert.strictEqual(applyProjectParameters(f,setParameterMode(b,'A')),f);const committed=commitParameterBase(b);const reload=importProjectParameters(exportProjectParameters(committed),'horologium');assert.deepEqual(applyProjectParameters(f,reload),g);
});
import {createProjectCatalog} from '../src/project-catalog.js';
test('current mutable HOROLOGIUM links preserve old official module alias and exact cursor',async()=>{
 const c=createProjectCatalog();const v=await c.fromQuery(new URLSearchParams('film=horologium&module=research-horologium-active.js&t=4&w=640&h=360'));assert.equal(v.film.id,'horologium');assert.equal(v.moduleName,'research-horologium-v2-active.js');assert.equal(v.time,4);assert.deepEqual(v.resolution,[640,360]);assert.equal(v.warning,null);assert.deepEqual(v.film.frame(4),active.frame(4));
});
