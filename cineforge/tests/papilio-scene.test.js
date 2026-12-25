import test from 'node:test';import assert from 'node:assert/strict';
import {createPapilio,inspectPapilioParts} from '../examples/papilio-scene.js';
import {film as baseline} from '../examples/research-papilio-baseline.js';
import {film as anatomy} from '../examples/research-papilio-anatomy.js';
import {film as tall} from '../examples/papilio-antenna-probe.js';
import {film as material} from '../examples/research-papilio-material.js';
import {buildGpuScene} from '../src/gpu-scene.js';
const ntris=f=>f.objects.reduce((s,o)=>s+o.mesh.indices.length/3,0);
const frozen=f=>(({objects,...rest})=>rest)(f);
test('PAPILIO frame deterministic and object IDs stable; four wings, exactly six planted feet, no discarded geometry',()=>{
 const a=anatomy.frame(4),b=anatomy.frame(4);assert.deepEqual(a,b);assert.equal(new Set(a.objects.map(o=>o.id)).size,a.objects.length);assert.equal(a.objects.filter(o=>o.part==='wing-membrane').length,4);
 const {body,leaf}=inspectPapilioParts();assert.equal(body.feet.length,6);for(const [x,y,z] of body.feet)assert.ok(Math.abs(leaf.height(x,z)-y)<1e-6);const g=buildGpuScene(a);assert.equal(g.triangleCount,ntris(a));assert.ok(g.triangleCount<500000);
});
test('same calibrated frame for A/B geometry and material; raised antenna changes only two meshes; cuticle and matched scales keep triangle count',()=>{
 const a=baseline.frame(4),b=anatomy.frame(4),c=tall.frame(4),d=material.frame(4);assert.deepEqual(frozen(a),frozen(b));assert.deepEqual(frozen(b),frozen(c));assert.deepEqual(frozen(c),frozen(d));
 let changed=0;for(let i=0;i<b.objects.length;i++){let x=b.objects[i],y=c.objects[i];if(x.part==='antenna-left'||x.part==='antenna-right'){changed++;assert.notDeepEqual(x.mesh,y.mesh);assert.deepEqual({...y,mesh:x.mesh},x);}else assert.deepEqual(x,y)}assert.equal(changed,2);assert.equal(ntris(c),ntris(d));
 const lc=c.objects.find(o=>o.id==='papilio-leaf-blade'),ld=d.objects.find(o=>o.id==='papilio-leaf-blade');assert.deepEqual({...ld,material:lc.material},lc);assert.equal(ld.material.kind,'glazed-ceramic');
});
import {film as active} from '../examples/research-papilio-active.js';
import {createProjectParameters,updateProjectParameter,setParameterMode,applyProjectParameters,commitParameterBase,exportProjectParameters,importProjectParameters} from '../src/project-parameters.js';
test('PAPILIO official material and studio light editable via existing live A/B controls; A and commit/reset preserve state',()=>{
 let f=active.frame(4),state=createProjectParameters('papilio');assert.strictEqual(applyProjectParameters(f,state),f);assert.strictEqual(applyProjectParameters(f,setParameterMode(state,'B')),f);
 let b=updateProjectParameter(updateProjectParameter(updateProjectParameter(state,'grain',.15),'roughness',.1),'sunIntensity',.75);let g=applyProjectParameters(f,b);let ix=f.objects.findIndex(o=>o.material.kind==='leaf-thin-parity');assert.ok(ix>=0);assert.equal(g.objects[ix].material.kind,f.objects[ix].material.kind);assert.ok(g.objects[ix].material.grain>f.objects[ix].material.grain);assert.ok(g.objects[ix].material.roughness>f.objects[ix].material.roughness);assert.strictEqual(g.objects[ix].mesh,f.objects[ix].mesh);assert.equal(g.sun.intensity,f.sun.intensity*.75);assert.strictEqual(applyProjectParameters(f,setParameterMode(b,'A')),f);let commit=commitParameterBase(b);assert.deepEqual(applyProjectParameters(f,importProjectParameters(exportProjectParameters(commit),'papilio')),g);
});
