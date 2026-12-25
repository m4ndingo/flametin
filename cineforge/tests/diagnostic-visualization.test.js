import test from 'node:test';
import assert from 'node:assert/strict';
import {visualizeDiagnosticBuffers} from '../src/diagnostic-visualization.js';
test('real buffer contract visualizes albedo, roughness, normal, depth and work with explicit scale; sky and specular unavailable are honest',()=>{
 const width=2,height=1,samples=1,guides=new Float32Array([0,1,0,2,0,0,0,-1]),aux=new Float32Array(2*4*6);
 aux.set([.25,.25,.25,0],0);aux.set([0,1,0,.4],8);aux.set([0,16,5,20,0,0,1,0],16);aux.set([.5,.4,.3,60,0,0,0,5],24);aux.set([.1,.2,.3,0],32);aux.set([0,0,0,-1,.1,.2,.3,-1],40);
 const d=visualizeDiagnosticBuffers({width,height,samples,guides,aux});const get=id=>d.views.find(x=>x.id===id).pixels;
 assert.equal(d.stats.hitPixels,1);assert.equal(d.stats.workMax,80);assert.equal(d.stats.raysMax,5);
 assert.deepEqual([...get('roughness')],[102,102,102,255,0,0,0,255]);assert.deepEqual([...get('normal')],[128,255,128,255,0,0,0,255]);
 assert.deepEqual([...get('depth').slice(4)],[255,255,255,255]);assert.ok(get('albedo')[0]>127);
 assert.equal(d.stats.reflectionAvailable,false);assert.equal(d.views.some(x=>x.id==='specular'),false);
 assert.throws(()=>visualizeDiagnosticBuffers({width,height,samples:2,guides,aux}));
 assert.throws(()=>visualizeDiagnosticBuffers({width,height,samples,guides,aux:aux.slice(0,8)}));
});
