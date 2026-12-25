import test from 'node:test';
import assert from 'node:assert/strict';
import {film as base} from '../examples/research-grua-active.js';
import {film as revision,isCabinPaint} from '../examples/research-grua-cabin-paint.js';
import {films as close} from '../examples/research-grua-cabin-paint-diagnostic.js';
function compare(a,b){
 const {objects:A,...fa}=a,{objects:B,...fb}=b;assert.deepEqual(fa,fb);assert.equal(A.length,B.length);
 let affected=0;
 for(let i=0;i<A.length;i++){const o=A[i],p=B[i];if(isCabinPaint(o)){affected++;assert.equal(p.mesh,o.mesh);const {material:m,...o0}=o,{material:n,...p0}=p;assert.deepEqual(o0,p0);const {color:c1,roughness:r1,grain:g1,...m0}=m,{color:c2,roughness:r2,grain:g2,...n0}=n;assert.deepEqual(m0,n0);assert.notDeepEqual(c1,c2);assert.notEqual(r1,r2);assert.notEqual(g1,g2);}else assert.equal(p,o);}
 assert.ok(affected>150);return affected;
}
test('paint values change only cabin sheet panels, no other parts or variables',()=>{for(const t of [4,9,14])compare(base.frame(t),revision.frame(t));});
test('isolated material control on actual geometry with identical neutral camera and light',()=>{compare(close[0].frame(4),close[1].frame(4));});
