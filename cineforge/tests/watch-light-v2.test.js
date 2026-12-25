import {test} from 'node:test';
import assert from 'node:assert/strict';
import {film as active} from '../examples/research-horologium-active.js';
import {film,applyWatchRakingKey} from '../examples/research-horologium-light-v2.js';

test('watch raking key changes only sun direction; no mutation at locked pose',()=>{
  const before=active.frame(4),result=applyWatchRakingKey(before);
  assert.notDeepEqual(before.sun.direction,result.sun.direction);
  assert.equal(result.objects,before.objects);
  assert.equal(result.camera,before.camera);
  assert.equal(result.environment,before.environment);
  assert.deepEqual({...result,sun:{...result.sun,direction:before.sun.direction}},before);
  assert.deepEqual(before.sun.direction,[-.70,.89,-.30]);
  assert.ok(result.sun.direction.every(Number.isFinite));
});
test('watch light study descriptor is deterministic at same time',()=>{
  const f=film.frame(4),base=active.frame(4);
  assert.equal(f.time,base.time);
  assert.deepEqual({...f,sun:base.sun},base);
  assert.deepEqual(f.sun,film.frame(4).sun);
});
