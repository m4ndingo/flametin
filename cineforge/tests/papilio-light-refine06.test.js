import test from 'node:test';
import assert from 'node:assert/strict';
import {film as current} from '../examples/research-papilio-refine05-raised-combined.js';
import {films,applyPapilioBalancedKey,applyPapilioReflectorFill} from '../examples/research-papilio-refine06-light.js';
import {createHash} from 'node:crypto';

const strip=f=>{const {sun,lights,objects,...rest}=f;return rest;};
function exactObjectsHash(objects) {
 const h=createHash('sha256');
 for(const o of objects){
  const {mesh,...rest}=o;
  h.update(JSON.stringify(rest));
  for (const [k,v] of Object.entries(mesh)) {
   h.update(k);
   h.update(ArrayBuffer.isView(v)?Buffer.from(v.buffer,v.byteOffset,v.byteLength):JSON.stringify(v));
  }
 }
 return h.digest('hex');
}
test('Both lighting hypotheses are pure: object, camera and environment preserved',()=>{
 const f=current.frame(4);
 const key=applyPapilioBalancedKey(f), fill=applyPapilioReflectorFill(f);
 assert.deepEqual(strip(key),strip(f));
 assert.deepEqual(strip(fill),strip(f));
 assert.strictEqual(key.objects,f.objects);
 assert.strictEqual(fill.objects,f.objects);
 assert.strictEqual(key.lights,f.lights);
 assert.equal(fill.lights.length,1);
 assert.deepEqual(f.sun,{direction:[-.64,.76,-.30],color:[1,.84,.55],intensity:3.2,angularRadius:.15});
 assert.deepEqual(f.lights,[]);
 assert.deepEqual(key.sun,{...f.sun,direction:[-.15,.88,-.45]});
 assert.deepEqual(fill.sun,{...f.sun,intensity:2.85});
});
test('Both loadable scene descriptors keep byte-exact geometry and material state',()=>{
 const f=current.frame(4), hash=exactObjectsHash(f.objects);
 for(const candidate of films){
  const changed=candidate.frame(4);
  assert.deepEqual(strip(changed),strip(f));
  assert.equal(exactObjectsHash(changed.objects),hash);
  assert.equal(candidate.duration,current.duration);
  assert.equal(candidate.fps,current.fps);
 }
});
