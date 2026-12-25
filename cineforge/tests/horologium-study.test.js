import test from 'node:test';import assert from 'node:assert/strict';
import {film as current} from '../examples/research-horologium-active.js';
import {film as baseline} from '../examples/research-horologium-baseline.js';
import {buildGpuScene} from '../src/gpu-scene.js';
import {createProjectParameters,updateProjectParameter,applyProjectParameters,setParameterMode} from '../src/project-parameters.js';
import * as api from '../src/engine.js';
test('watch final frame reproducible, stable semantic IDs, finite complete procedural geometry and time-correct gear train',()=>{
 const a=current.frame(4),b=current.frame(4),c=current.frame(5),base=baseline.frame(4);
 assert.deepEqual(a,b);assert.equal(current.duration,8);assert.equal(current.fps,24);
 assert.equal(a.objects.length,57);assert.equal(new Set(a.objects.map(o=>o.id)).size,57);assert.deepEqual(a.objects.map(o=>o.id),c.objects.map(o=>o.id));
 assert.equal(a.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0),159074);
 assert.equal(buildGpuScene(a).triangleCount,159074);assert.ok(base.objects.reduce((n,o)=>n+o.mesh.indices.length/3,0)<159074);
 for(const o of a.objects){assert.ok(o.mesh.positions.every(Number.isFinite)&&o.mesh.normals.every(Number.isFinite));assert.ok(o.id&&o.groupId&&o.part&&o.category);}
 for(const key of ['h-gear-a','h-gear-b-pinion','h-gear-b-wheel','h-gear-c','h-gear-reduction-lower-wheel','h-gear-reduction-lower-pinion']){
  const x=a.objects.find(o=>o.id===key),y=c.objects.find(o=>o.id===key);assert.strictEqual(x.mesh,y.mesh);assert.notDeepEqual(x.rotation,y.rotation);
 }
 assert.deepEqual(a.objects.find(o=>o.id==='h-balance-wheel').rotation,c.objects.find(o=>o.id==='h-balance-wheel').rotation);
});
test('neutral A exact, edited B lighting effective without changing mechanical geometry',()=>{
 const a=current.frame(4),state=createProjectParameters(current.id),edited=updateProjectParameter(state,'sunIntensity',.75);
 assert.strictEqual(applyProjectParameters(a,state),a);
 const b=applyProjectParameters(a,edited);assert.equal(b.sun.intensity,a.sun.intensity*.75);assert.strictEqual(b.objects,a.objects);assert.strictEqual(b.camera,a.camera);
 assert.strictEqual(applyProjectParameters(a,setParameterMode(edited,'A')),a);
});
test('public API exports original generic mechanical and surface helpers without imported scenes',()=>{
 for(const n of ['createInvoluteSpurGear','contouredMechanicalPlate','turnedMechanicalProfile','slottedMechanicalScrew','createBalanceWheelMesh','createHairspringMesh','createPivotJewelMesh','withMachinedGearNormals','withMachiningPhase','createAuxiliaryReduction','refineCoastalFlakes','createSmoothBalanceCockMesh','sampleMonotoneContour'])assert.equal(typeof api[n],'function',n);
});
