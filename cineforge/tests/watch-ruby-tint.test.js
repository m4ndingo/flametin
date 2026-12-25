import {test} from 'node:test';
import assert from 'node:assert/strict';
import {film as base} from '../examples/research-horologium-active.js';
import {film as candidate,applyWatchRubyTint} from '../examples/research-horologium-ruby-tint.js';
test('ruby tint changes only color of five jewel objects, no geometry, light or opacity changes',()=>{
 let a=base.frame(4),b=candidate.frame(4);let changed=0;
 let {objects:ao,...ac}=a,{objects:bo,...bc}=b;assert.deepEqual(ac,bc);assert.equal(ao.length,bo.length);
 for(let j=0;j<ao.length;j++){let o=ao[j],p=bo[j];if(o.id?.startsWith('h-balance-')&&o.part?.endsWith('-jewel')){changed++;assert.notDeepEqual(o.material.color,p.material.color);assert.deepEqual({...p,material:{...p.material,color:o.material.color}},o)}else assert.deepEqual(p,o)}assert.equal(changed,5);assert.throws(()=>applyWatchRubyTint(a,{color:[0,1.1,0]}),/RGB/);
});
