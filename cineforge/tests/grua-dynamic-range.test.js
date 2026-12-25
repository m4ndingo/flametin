import test from 'node:test';
import assert from 'node:assert/strict';
import {film as old} from '../examples/research-grua-pavement-active.js';
import {film as current} from '../examples/research-grua-range-active.js';
import {films} from '../examples/research-grua-tonal-experiments.js';
import {calibrateWallAlbedo,matchEnvironmentRadiance} from '../examples/research-grua-wall-fill.js';
import {packGpuParams} from '../src/webgpu-renderer.js';
test('each tone experiment retains all radiance-affecting inputs, only two presentation pads differ',()=>{
 for(const candidate of films)for(const t of [.677543325357117,4,9,14]){
  const a=old.frame(t),b=candidate.frame(t);const {toneMap,...env}=b.environment;assert.deepEqual(env,a.environment);assert.deepEqual({...b,environment:a.environment},a);
  const x=packGpuParams(a,854,480,64057),y=packGpuParams(b,854,480,64057);for(let i=0;i<x.u32.length;i++)if(i!==55&&i!==63)assert.equal(x.u32[i],y.u32[i]);assert.ok(toneMap.shadows>=0&&toneMap.highlights>=0);
 }
});
test('final only changes the selected wall albedo, sky indirect, and tone, never geometry or original exposure',()=>{
 for(const t of [.677543325357117,4,9,14]){
  const a=matchEnvironmentRadiance(calibrateWallAlbedo(old.frame(t))),b=current.frame(t);const {toneMap,...env}=b.environment;
  assert.deepEqual(toneMap,{shadows:.4,highlights:.85});assert.deepEqual({...b,environment:env},a);assert.equal(a.environment.exposure,old.frame(t).environment.exposure);
 }
});
