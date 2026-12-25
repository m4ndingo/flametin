import test from 'node:test';
import assert from 'node:assert/strict';
import {createLivePreview} from '../src/live-preview.js';
const frame=n=>({objects:[],camera:{eye:[n,1,3],target:[0,0,0]}});
const tick=()=>new Promise(r=>setImmediate(r));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
function harness({gpuInit=null,prepare=null,sample=null,paintWait=null,presentWait=null,verify=null,capturePose=false}={}){
 const callbacks=new Map();let id=0;
 const schedule=fn=>{callbacks.set(++id,fn);return id;},cancel=i=>callbacks.delete(i);
 function paint(){const q=[...callbacks.values()];callbacks.clear();for(const f of q)f();}
 const rasterFrames=[],gpuFrames=[],samples=[],sampleOptions=[],statuses=[];let presentCalls=0;let rasterCreates=0,gpuCreates=0,rasterDisposals=0,gpuDisposals=0,rasterClears=0;
 function canvas(){const events=new Map();return {width:0,height:0,toBlob(cb){cb(new Blob(['raster'],{type:'image/png'}));},addEventListener:(name,fn)=>events.set(name,fn),removeEventListener:name=>events.delete(name),fire(name){events.get(name)?.({preventDefault(){}});}};}
 const rasterCanvas=canvas(),physicalCanvas=canvas();
 let nativeStatus;
 const ctl=createLivePreview({rasterCanvas,physicalCanvas,onStatus:s=>statuses.push(s),requestFrame:schedule,cancel,afterPaint:()=>paintWait?.promise??Promise.resolve(),
   createRaster(){rasterCreates++;return {render:(f,o)=>rasterFrames.push([f,o]),clearMeshes(){rasterClears++;},dispose(){rasterDisposals++;}};},
   async createPhysical(canvas,opts){gpuCreates++;nativeStatus=opts.onStatus;if(gpuInit)await gpuInit.promise;return {
    samples:0,info:{geometryReused:true},
    async setFrame(f,o){this.samples=0;gpuFrames.push([f,o]);if(prepare)await prepare.promise;},
    async sample(n,opts){samples.push(n);sampleOptions.push(opts);if(sample)await sample.promise;this.samples+=n;},
    async verifyFrame(){return verify?await verify():{status:"ok"};},
    async present(){presentCalls++;if(presentWait)await presentWait.promise;},
    async capture(){return new Blob([capturePose?String(gpuFrames.at(-1)?.[0].camera.eye[0]):'physical'],{type:'image/png'});},
    dispose(){gpuDisposals++;}
   };}
 });
 return {ctl,paint,callbacks,rasterFrames,gpuFrames,samples,sampleOptions,statuses,rasterCanvas,physicalCanvas,get presentCalls(){return presentCalls;},
  get rasterCreates(){return rasterCreates;},get gpuCreates(){return gpuCreates;},get rasterDisposals(){return rasterDisposals;},get rasterClears(){return rasterClears;},get gpuDisposals(){return gpuDisposals;},nativeStatus:e=>nativeStatus?.(e)};
}
test('raster coalesces edits and never initializes WebGPU; context loss and restore',async()=>{
 const h=harness();h.ctl.setMode('raster');
 h.ctl.request(frame(1));h.ctl.request(frame(2));h.ctl.request(frame(3),{aspect:1});
 assert.equal(h.callbacks.size,1);h.paint();
 assert.equal(h.rasterCreates,1);assert.equal(h.gpuCreates,0);
 assert.equal(h.rasterFrames.length,1);assert.equal(h.rasterFrames[0][0].camera.eye[0],3);
 assert.equal(h.rasterCanvas.width,432);assert.equal(h.rasterCanvas.height,432);
 assert.equal(h.statuses.at(-1).quality,'draft');
 h.rasterCanvas.fire('webglcontextlost');assert.equal(h.statuses.at(-1).state,'error');
 h.ctl.request(frame(4));h.paint();assert.equal(h.rasterFrames.length,1);
 h.rasterCanvas.fire('webglcontextrestored');h.paint();assert.equal(h.rasterFrames.at(-1)[0].camera.eye[0],4);
 await h.ctl.dispose();
});
test('physical mode starts lazily and uses newest edit during initialization',async()=>{
 const init=deferred(),h=harness({gpuInit:init});
 h.ctl.request(frame(1));h.paint();assert.equal(h.gpuCreates,0);
 h.ctl.setMode('physical');h.paint();assert.equal(h.gpuCreates,1);
 h.ctl.request(frame(2),{reuseKey:'same-pose'});
 h.ctl.request(frame(3),{reuseKey:'latest-pose'});
 init.resolve();await tick();
 assert.equal(h.gpuFrames.length,1);assert.equal(h.gpuFrames[0][0].camera.eye[0],3);
 assert.deepEqual(h.gpuFrames[0][1],{width:384,height:216,reuseKey:'latest-pose'});
 assert.deepEqual(h.samples,[1]);
 assert.equal(h.statuses.at(-1).quality,'physical-preview');
 assert.equal(h.statuses.at(-1).samples,1);
 assert.equal(h.statuses.at(-1).geometryReused,true);
 await h.ctl.dispose();
});
test('physical preview finishes in-flight pose with superseded metadata then samples only newest edit',async()=>{
 const prep=deferred(),h=harness({prepare:prep});
 h.ctl.setMode('physical');h.ctl.request(frame(1),{projectKey:'one',parameterMode:'A',time:1});h.paint();await tick();
 h.ctl.request(frame(2));h.ctl.request(frame(3),{projectKey:'two',parameterMode:'B',time:3});assert.equal(h.gpuFrames.length,1);
 prep.resolve();await tick();assert.deepEqual(h.samples,[1]);
 assert.equal(h.statuses.at(-1).state,'frame');assert.equal(h.statuses.at(-1).superseded,true);
 assert.equal(h.statuses.at(-1).projectKey,'one');assert.equal(h.statuses.at(-1).parameterMode,'A');assert.equal(h.statuses.at(-1).time,1);
 h.paint();await tick();
 assert.equal(h.gpuFrames.length,2);assert.equal(h.gpuFrames[1][0].camera.eye[0],3);
 assert.deepEqual(h.samples,[1,1]);assert.equal(h.gpuCreates,1);
 assert.equal(h.statuses.at(-1).superseded,false);assert.equal(h.statuses.at(-1).projectKey,'two');assert.equal(h.statuses.at(-1).parameterMode,'B');assert.equal(h.statuses.at(-1).time,3);
 await h.ctl.dispose();
});
test('suspend waits in-flight sample and frees physical renderer before final export',async()=>{
 const sampling=deferred(),h=harness({sample:sampling});
 h.ctl.setMode('physical');h.ctl.request(frame(1));h.paint();await tick();
 assert.deepEqual(h.samples,[1]);let finished=false;
 const stopped=h.ctl.suspend().then(()=>{finished=true;});
 h.ctl.request(frame(2));h.paint();await tick();
 assert.equal(finished,false);assert.equal(h.gpuDisposals,0);
 sampling.resolve();await stopped;
 assert.equal(h.gpuDisposals,1);assert.equal(h.statuses.at(-1).state,'suspended');
 h.ctl.resume();h.paint();await tick();
 assert.equal(h.gpuCreates,2);assert.equal(h.gpuFrames.at(-1)[0].camera.eye[0],2);
 await h.ctl.dispose();
});
test('physical initialization failure remains explicit and does not spin',async()=>{
 const init=deferred(),h=harness({gpuInit:init});
 h.ctl.setMode('physical');h.ctl.request(frame(1));h.paint();init.reject(Error('No WebGPU adapter'));await tick();
 assert.equal(h.statuses.at(-1).state,'error');assert.match(h.statuses.at(-1).message,/No WebGPU adapter/);
 h.ctl.request(frame(2));h.paint();await tick();assert.equal(h.gpuCreates,1);
 h.ctl.setMode('raster');h.paint();assert.equal(h.rasterFrames.length,1);
 await h.ctl.dispose();
});

test('mode switch during pending initialization discards the obsolete GPU renderer; lost device is not reused',async()=>{
 const init=deferred(),h=harness({gpuInit:init});
 h.ctl.setMode('physical');h.ctl.request(frame(1));h.paint();
 h.ctl.setMode('raster');h.ctl.request(frame(2));
 init.resolve();await tick();h.paint();
 assert.equal(h.gpuDisposals,1);assert.equal(h.samples.length,0);
 assert.equal(h.rasterFrames.at(-1)[0].camera.eye[0],2);
 h.ctl.setMode('physical');h.paint();await tick();
 assert.equal(h.gpuCreates,2);assert.equal(h.samples.length,1);
 h.nativeStatus({state:'device-lost',message:'test device lost'});
 assert.equal(h.statuses.at(-1).state,'error');assert.equal(h.gpuDisposals,2);
 h.ctl.setMode('physical');h.paint();await tick();assert.equal(h.gpuCreates,3);
 await h.ctl.dispose();
});

test('raster mesh cache is cleared only on project change, and frame status has actual metadata',async()=>{
 const h=harness();h.ctl.setMode('raster');
 h.ctl.request(frame(1),{projectKey:'one',parameterMode:'A',time:1});h.paint();
 h.ctl.request(frame(2),{projectKey:'one',parameterMode:'B',time:2});h.paint();
 assert.equal(h.rasterClears,0);
 h.ctl.request(frame(3),{projectKey:'two',parameterMode:'B',time:3});h.paint();
 assert.equal(h.rasterClears,1);assert.equal(h.rasterCreates,1);
 assert.equal(h.statuses.at(-1).projectKey,'two');assert.equal(h.statuses.at(-1).time,3);
 assert.equal(h.statuses.at(-1).parameterMode,'B');assert.equal(h.statuses.at(-1).superseded,false);
 await h.ctl.dispose();
});

test('suspended raster snapshot is real independent Blob before explicit resource release',async()=>{
 const h=harness();h.ctl.setMode('raster');
 assert.equal(await h.ctl.snapshot(),null);
 h.ctl.request(frame(1));h.paint();
 await h.ctl.suspend({releasePhysical:false,releaseRaster:false});
 const blob=await h.ctl.snapshot({mode:'raster'});
 assert(blob instanceof Blob);assert.equal(await blob.text(),'raster');assert.equal(h.rasterDisposals,0);
 await h.ctl.suspend({releaseRaster:true});
 assert.equal(h.rasterDisposals,1);assert.equal(await h.ctl.snapshot({mode:'raster'}),null);
 assert.equal(await blob.text(),'raster');
 await h.ctl.dispose();
});

test('suspended physical snapshot reads retained sample and can survive device release',async()=>{
 const h=harness();h.ctl.setMode('physical');
 assert.equal(await h.ctl.snapshot({mode:'physical'}),null);
 h.ctl.request(frame(1));h.paint();await tick();
 await h.ctl.suspend({releasePhysical:false});
 const blob=await h.ctl.snapshot({mode:'physical'});
 assert(blob instanceof Blob);assert.equal(await blob.text(),'physical');assert.equal(h.gpuDisposals,0);
 await h.ctl.suspend({releasePhysical:true});
 assert.equal(h.gpuDisposals,1);assert.equal(await blob.text(),'physical');
 assert.equal(await h.ctl.snapshot({mode:'physical'}),null);
 await h.ctl.dispose();
});

test('physical preview reveals canvas before copying retained sample and reports frame only after present',async()=>{
 const paintWait=deferred(),presentWait=deferred(),h=harness({paintWait,presentWait});
 h.ctl.setMode('physical');h.ctl.request(frame(1),{projectKey:'one',parameterMode:'A',time:1});h.paint();await tick();
 assert.deepEqual(h.samples,[1]);assert.deepEqual(h.sampleOptions,[{present:false}]);
 assert.equal(h.presentCalls,0);assert.equal(h.statuses.at(-1).state,'presenting');
 assert.equal(h.statuses.at(-1).projectKey,'one');
 paintWait.resolve();await tick();assert.equal(h.presentCalls,1);assert.equal(h.statuses.at(-1).state,'presenting');
 presentWait.resolve();await tick();assert.equal(h.statuses.at(-1).state,'frame');
 assert.deepEqual(h.samples,[1]);await h.ctl.dispose();
});

test('suspend between compute and canvas reveal does not present obsolete preview',async()=>{
 const paintWait=deferred(),h=harness({paintWait});
 h.ctl.setMode('physical');h.ctl.request(frame(1));h.paint();await tick();
 assert.equal(h.statuses.at(-1).state,'presenting');
 const stopped=h.ctl.suspend({releasePhysical:false});
 paintWait.resolve();await stopped;
 assert.equal(h.presentCalls,0);assert.equal(h.statuses.at(-1).state,'suspended');
 const blob=await h.ctl.snapshot({mode:'physical'});assert(blob instanceof Blob);
 await h.ctl.dispose();
});

 test('physical preview rejects missing expected geometry before revealing a false frame',async()=>{
 const h=harness({verify:async()=>({status:'empty-geometry',reason:'GPU sin impactos'})});
 h.ctl.setMode('physical');h.ctl.request(frame(1));h.paint();await tick();
 assert.equal(h.presentCalls,0);assert.equal(h.statuses.at(-1).state,'error');assert.match(h.statuses.at(-1).message,/GPU sin impactos/);await h.ctl.dispose();
 });
test('raster A/B comparison uses two real poses on one renderer, one timestamp and no WebGPU; single view restores',async()=>{
 const h=harness();h.ctl.setMode('raster');
 const a=frame(1),b=frame(2),keys=[];
 h.ctl.request(b,{projectKey:'same',time:2.8,aspect:16/9,comparison:{frameA:a,frameB:b,aKey:'A',bKey:'B',draw:o=>{
  keys.push([o.source,o.width,o.height,o.time]);o.renderA();o.renderB();
 }}});
 h.paint();
 assert.equal(h.rasterCreates,1);assert.equal(h.gpuCreates,0);assert.deepEqual(h.rasterFrames.map(x=>x[0]),[a,b]);assert.equal(h.statuses.at(-1).comparison,true);assert.equal(h.statuses.at(-1).time,2.8);
 assert.deepEqual(keys,[[h.rasterCanvas,768,432,2.8]]);
 h.ctl.request(b,{projectKey:'same',time:2.8});h.paint();
 assert.equal(h.rasterFrames.length,3);assert.equal(h.statuses.at(-1).comparison,false);await h.ctl.dispose();
});

test('one-shot exact frozen draft while suspended does not schedule or initialize GPU',async()=>{
 const h=harness();h.ctl.setMode('raster');h.ctl.request(frame(1),{frameFingerprint:'pose-one'});h.paint();
 assert.equal(h.statuses.at(-1).frameFingerprint,'pose-one');
 h.ctl.request(frame(2),{frameFingerprint:'pending'});await h.ctl.suspend({releasePhysical:false,releaseRaster:false});
 const result=await h.ctl.captureRasterFrame(frame(3),{aspect:854/480,projectKey:'same'});
 assert.equal(h.rasterFrames.at(-1)[0].camera.eye[0],3);
 assert.equal(h.rasterFrames.at(-1)[1].aspect,854/480);
 assert.equal(await result.blob.text(),'raster');assert.equal(result.width,768);assert.equal(result.height,431);
 assert.equal(h.callbacks.size,0);assert.equal(h.gpuCreates,0);assert.equal(h.ctl.suspended,true);
 await h.ctl.dispose();
});

test('physical A/R uses one verified 1-spp renderer, caches A, invalidates pose and never presents a mismatched raster',async()=>{
 const h=harness({capturePose:true});h.ctl.setMode('physical');
 const request=(a,b,id='pose-one')=>h.ctl.request(frame(b),{aspect:4/3,time:id==='pose-one'?2:3,physicalComparison:{
  frameA:frame(a),frameB:frame(b),aKey:id+'|A'+a,bKey:id+'|B'+b,reuseA:id,reuseB:id,identity:id,pairKey:id+'|'+a+'|'+b
 }});
 request(1,2);h.paint();await tick();
 let pair=h.statuses.at(-1);assert.equal(pair.state,'comparison-frame');
 assert.deepEqual(h.samples,[1,1]);assert.equal(h.gpuCreates,1);assert.equal(h.rasterCreates,0);assert.equal(h.presentCalls,0);assert.equal(await pair.a.text(),'1');assert.equal(await pair.b.text(),'2');
 assert.equal(pair.width,288);assert.equal(pair.height,216);
 request(1,4);h.paint();await tick();pair=h.statuses.at(-1);
 assert.equal(pair.reusedA,true);assert.equal(pair.reusedB,false);assert.deepEqual(h.samples,[1,1,1]);assert.equal(await pair.a.text(),'1');assert.equal(await pair.b.text(),'4');
 request(1,4,'pose-two');h.paint();await tick();pair=h.statuses.at(-1);assert.equal(pair.reusedA,false);assert.deepEqual(h.samples,[1,1,1,1,1]);
 assert.equal(h.gpuCreates,1);await h.ctl.suspend({releasePhysical:true});assert.equal(h.gpuDisposals,1);
 await h.ctl.dispose();
});
test('failed second physical sample never yields comparison-frame',async()=>{
 let verifies=0;const h=harness({verify:async()=>++verifies===1?{status:'ok'}:{status:'empty-geometry',reason:'failed B'}});
 h.ctl.setMode('physical');h.ctl.request(frame(2),{physicalComparison:{frameA:frame(1),frameB:frame(2),aKey:'A',bKey:'B',identity:'pose',pairKey:'pair'}});h.paint();await tick();
 assert.equal(h.statuses.some(s=>s.state==='comparison-frame'),false);assert.equal(h.statuses.at(-1).state,'error');assert.match(h.statuses.at(-1).message,/failed B/);
 await h.ctl.dispose();
});
