import test from 'node:test';
import assert from 'node:assert/strict';
import {Renderer} from '../src/renderer.js';
import {createLivePreview} from '../src/live-preview.js';
const tick=()=>new Promise(r=>setImmediate(r));
const frame=n=>({objects:[],camera:{eye:[n,1,3],target:[0,0,0]},time:n});
const gate=()=>{let release;const promise=new Promise(r=>release=r);return {promise,release}};
async function fixture(fn){
 const original=Renderer.createAsync,starts=[],preps=[],draws=[],disposals=[],statuses=[],rafs=new Map();let serial=0;
 Renderer.createAsync=async(_canvas,{signal,onStatus})=>{
  const n=starts.length+1,done=gate();starts.push({signal,done});onStatus({message:'base shader pending'});await done.promise;
  return {async prepareFrameAsync(f,opts){preps.push({time:f.time,signal:opts.signal});},render(f,opts){draws.push({time:f.time,aspect:opts.aspect});},dispose(){disposals.push(n);}};
 };
 const ctl=createLivePreview({rasterCanvas:{},physicalCanvas:{},onStatus:e=>statuses.push(e),requestFrame:f=>{rafs.set(++serial,f);return serial},cancel:i=>rafs.delete(i)});
 const paint=async()=>{const q=[...rafs.values()];rafs.clear();for(const f of q)f();await tick();};
 const req=(n,projectKey='known',aspect=2)=>ctl.request(frame(n),{projectKey,aspect,frameFingerprint:'frame-'+n});
 try{await fn({ctl,starts,preps,draws,disposals,statuses,rafs,paint,req});}
 finally{for(const r of starts)r.done.release();await ctl.dispose();Renderer.createAsync=original;}
}
test('cold raster base creation survives only same known-project edits; fresh latest frame wins',()=>fixture(async x=>{
 x.ctl.setMode('raster');x.req(1);await x.paint();assert.equal(x.starts.length,1);
 x.req(2);x.req(3,'known',1.25);assert.equal(x.starts[0].signal.aborted,false);
 x.starts[0].done.release();await tick();await x.paint();
 assert.equal(x.starts.length,1);assert.deepEqual(x.draws,[{time:3,aspect:1.25}]);assert.deepEqual(x.preps.map(x=>x.time),[3]);
 assert.equal(x.statuses.filter(e=>e.state==='frame').length,1);assert.equal(x.statuses.at(-1).frameFingerprint,'frame-3');
 await x.ctl.dispose();assert.deepEqual(x.disposals,[1]);
}));
test('deferred same-project invalidation may retain base job, but no stale request is drawn',()=>fixture(async x=>{
 x.ctl.setMode('raster');x.req(1);await x.paint();x.ctl.invalidateIntent({preserveRasterInitialization:true,projectKey:'known'});assert.equal(x.starts[0].signal.aborted,false);
 x.starts[0].done.release();await tick();await x.paint();assert.deepEqual(x.draws,[]);assert.deepEqual(x.preps,[]);assert.equal(x.rafs.size,0);
 x.req(4);await x.paint();assert.equal(x.starts.length,1);assert.deepEqual(x.draws,[{time:4,aspect:2}]);
}));
test('soft retain requires an identical known project; switch and off retire cold candidates',()=>fixture(async x=>{
 x.ctl.setMode('raster');x.req(1);await x.paint();x.ctl.invalidateIntent({preserveRasterInitialization:true,projectKey:'other'});assert.equal(x.starts[0].signal.aborted,true);
 x.req(2,'other');x.starts[0].done.release();await tick();await x.paint();assert.equal(x.starts.length,2);assert.deepEqual(x.disposals,[1]);assert.deepEqual(x.draws,[]);
 x.ctl.setMode('off');assert.equal(x.starts[1].signal.aborted,true);x.starts[1].done.release();await tick();await x.paint();assert.deepEqual(x.disposals,[1,2]);assert.deepEqual(x.draws,[]);assert.equal(x.rafs.size,0);
}));
