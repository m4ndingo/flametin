import {test} from 'node:test';import assert from 'node:assert/strict';
import {Renderer,rasterShaderSources} from '../src/renderer.js';
import {GENERIC_OPAQUE_PROFILE,assertGenericOpaqueFrame,genericOpaqueFragment} from '../src/opaque-raster-profile-v1.js';
import {recordingGL} from './modelkit-shader-profile-harness.mjs';
import {createHash} from 'node:crypto';
const tick=ms=>new Promise(r=>setTimeout(r,ms));
async function waitFor(fn){for(let i=0;i<100;i++){if(fn())return;await tick(2);}throw Error('timed out waiting for state');}
function dom(search='',glMock=null){
 const m=new Map(),raf=new Map();let sequence=0,glRequests=0,wireStrokes=0;
 const ctx={clearRect(){},fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},stroke(){wireStrokes++;}};
 function el(id){return {id,textContent:'',value:'',checked:false,hidden:false,disabled:false,style:{},listeners:new Map(),addEventListener(n,fn){this.listeners.set(n,fn)},fire(n,e={}){return this.listeners.get(n)?.(e)},setAttribute(){},append(child){m.set(child.id,child)},getBoundingClientRect(){return {width:320,height:180}},getContext(kind){glRequests++;return id==='wire-view'&&kind==='2d'?ctx:id==='view'&&kind==='webgl2'?glMock:null}}}
 for(const id of ['view','wire-view','stage-view','backend','status','play','zoom-in','zoom-out','top','reset','wire','orientation','slats','radius','stage','slat-count','radius-count','parts','unique','cached','slots','triangles','bytes','ms'])m.set(id,el(id));
 m.get('wire-view').hidden=true;m.get('orientation').value='vertical';m.get('slats').value='12';m.get('radius').value='3';m.get('stage').checked=true;
 global.document={getElementById:id=>m.get(id),createElement:()=>el('')};global.window=el('window');window.devicePixelRatio=1;window.location={search};
 global.requestAnimationFrame=f=>{raf.set(++sequence,f);return sequence};global.cancelAnimationFrame=i=>raf.delete(i);global.ResizeObserver=class{observe(){}};
 return {m,raf,get glRequests(){return glRequests},get wireStrokes(){return wireStrokes},flush(){const work=[...raf];raf.clear();for(const [,f]of work)f(performance.now());}}
}
test('ModelKit gate keeps shell cold, waits exact prewarm and draws latest selected frame once; abort stale page',async()=>{
 const original=Renderer.createAsync,env=dom(),e=id=>env.m.get(id);let builds=0,prepared=0,draws=0,disposed=0,releaseCreate,releasePrep,received;
 const candidate={prepareFrameAsync:(frame,opts)=>{prepared++;assert.equal(opts.quality,'cine');received=frame;return new Promise(r=>releasePrep=r)},render:(frame,opts)=>{draws++;assert.equal(opts.quality,'cine');received=frame;},dispose(){disposed++},clearMeshes(){}};
 Renderer.createAsync=async(_canvas,{signal,onStatus,...rest})=>{assert.deepEqual(rest,{},'default path must not request profile');builds++;onStatus({message:'compiling',parallel:true});return new Promise(r=>releaseCreate=()=>r(candidate));};
 try{
  await import('../src/modelkit-page.js?test-gate');assert.equal(env.glRequests,0);assert.equal(builds,0);assert.equal(window.modelkitInspector.build,null);
  assert.match(e('backend').textContent,/en espera/);e('slats').value='14';e('slats').fire('input');assert.equal(builds,0);
  const started=e('start-3d').fire('click');await waitFor(()=>builds===1);assert.equal(window.modelkitInspector.build.opts.slats,14);assert.equal(draws,0);
  e('slats').value='15';e('slats').fire('input');releaseCreate();await waitFor(()=>prepared===1);assert.equal(draws,0);assert.equal(received.objects.filter(o=>/^slat-/.test(o.id)).length,15);
  releasePrep();await started;assert.equal(e('start-3d').hidden,true);assert.equal(env.raf.size,1);
  e('zoom-in').onclick();e('zoom-in').onclick();assert.equal(env.raf.size,1);env.flush();assert.equal(draws,1);
  window.fire('pagehide');assert.equal(disposed,1);assert.equal(e('start-3d').hidden,false);
  assert.equal(window.modelkitInspector.build,null);
  for(const id of ['parts','unique','cached','slots','triangles','bytes','ms'])assert.equal(e(id).textContent,'—');
  e('slats').value='16';e('slats').fire('input');assert.equal(e('slat-count').textContent,'16');assert.equal(window.modelkitInspector.build,null);assert.equal(env.raf.size,0);
  const startedAgain=e('start-3d').fire('click');await waitFor(()=>builds===2);assert.equal(window.modelkitInspector.build.opts.slats,16);
  window.fire('pagehide');releaseCreate();await startedAgain;assert.equal(disposed,2);assert.equal(draws,1);assert.match(e('backend').textContent,/en espera/);assert.equal(window.modelkitInspector.build,null);
 }finally{Renderer.createAsync=original;}
});

test('ModelKit fallback projects actual latest geometry only after explicit activation',async()=>{
 const original=Renderer.createAsync,env=dom(),e=id=>env.m.get(id);let creates=0;
 Renderer.createAsync=async()=>{creates++;throw Error('WebGL2 unsupported');};
 try{
  await import('../src/modelkit-page.js?test-fallback');
  e('orientation').value='horizontal';e('orientation').fire('input');
  e('slats').value='7';e('slats').fire('input');
  e('stage').checked=false;e('stage').fire('input');
  assert.equal(creates,0);assert.equal(env.glRequests,0);assert.equal(window.modelkitInspector.build,null);
  await e('start-3d').fire('click');
  assert.equal(creates,1);assert.equal(e('start-3d').hidden,true);assert.equal(e('view').hidden,true);assert.equal(e('wire-view').hidden,false);
  assert.match(e('backend').textContent,/proyección de malla real/);assert.match(e('status').textContent,/unsupported/);
  const build=window.modelkitInspector.build;assert.equal(build.opts.orientation,'horizontal');assert.equal(build.opts.slats,7);
  assert.equal(build.stats.parts,build.objects.length);assert.equal(build.objects.filter(o=>/^slat-/.test(o.id)).length,7);
  assert.equal(env.wireStrokes,0);assert.equal(env.raf.size,1);env.flush();assert.ok(env.wireStrokes>0);assert.equal(env.glRequests,1);
  window.fire('pagehide');assert.equal(window.modelkitInspector.build,null);assert.equal(e('view').hidden,false);assert.equal(e('wire-view').hidden,true);
  e('radius').value='2';e('radius').fire('input');assert.equal(window.modelkitInspector.build,null);assert.equal(env.raf.size,0);
 }finally{Renderer.createAsync=original;}
});

test('ModelKit pagehide during prewarm disposes stale renderer and leaves no draw',async()=>{
 const original=Renderer.createAsync,env=dom(),e=id=>env.m.get(id);let prepared=0,draws=0,disposed=0,release;
 Renderer.createAsync=async()=>({
  prepareFrameAsync(_frame,{signal}){prepared++;assert.equal(signal.aborted,false);return new Promise(r=>{release=()=>{assert.equal(signal.aborted,true);r()};});},
  render(){draws++;},dispose(){disposed++;},clearMeshes(){}
 });
 try{
  await import('../src/modelkit-page.js?test-prewarm-cancel');const started=e('start-3d').fire('click');
  await waitFor(()=>prepared===1);window.fire('pagehide');release();await started;
  assert.equal(disposed,1);assert.equal(draws,0);assert.equal(env.raf.size,0);assert.equal(window.modelkitInspector.build,null);
  assert.equal(e('start-3d').hidden,false);assert.equal(e('start-3d').disabled,false);assert.match(e('backend').textContent,/en espera/);
 }finally{Renderer.createAsync=original;}
});

test('exact URL profile stays cold; validated actual authored frame passed before context and latest controls still prewarm',async()=>{
 const original=Renderer.createAsync,env=dom('?shaderProfile='+GENERIC_OPAQUE_PROFILE),e=id=>env.m.get(id);let builds=0,prepares=0,draws=0,disposed=0,release,preparedFrame;
 const candidate={prepareFrameAsync(frame,opts){prepares++;preparedFrame=frame;assertGenericOpaqueFrame(frame,opts)},render(frame,opts){assertGenericOpaqueFrame(frame,opts);draws++},dispose(){disposed++},clearMeshes(){}};
 Renderer.createAsync=async(_canvas,o)=>{builds++;assert.equal(o.shaderProfile,GENERIC_OPAQUE_PROFILE);assertGenericOpaqueFrame(o.initialFrame);assert.equal(o.initialFrame.objects.filter(x=>/^slat-/.test(x.id)).length,14);return new Promise(r=>release=()=>r(candidate));};
 try{
  await import('../src/modelkit-page.js?test-generic-entry');assert.equal(env.glRequests,0);assert.equal(builds,0);assert.equal(window.modelkitInspector.build,null);assert.match(e('backend').textContent,/experimental/);
  e('slats').value='14';e('slats').fire('input');assert.equal(window.modelkitInspector.build,null);assert.equal(builds,0);
  const started=e('start-3d').fire('click');await waitFor(()=>builds===1);e('slats').value='15';e('slats').fire('input');release();await started;
  assert.equal(prepares,1);assert.equal(preparedFrame.objects.filter(x=>/^slat-/.test(x.id)).length,15);assert.equal(draws,0);assert.equal(env.raf.size,1);
  assert.match(e('backend').textContent,/experimental reducido/);assert.match(e('status').textContent,/no certificado/);assert.equal(e('wire-view').hidden,true);
  env.flush();assert.equal(draws,1);window.fire('pagehide');assert.equal(disposed,1);assert.match(e('backend').textContent,/experimental/);assert.equal(window.modelkitInspector.build,null);assert.equal(env.raf.size,0);
 }finally{Renderer.createAsync=original;}
});

test('unknown, empty and duplicate profile query refuses before module build or any context, never defaults to ordinary renderer',async()=>{
 const original=Renderer.createAsync;let creates=0;Renderer.createAsync=async()=>{creates++;throw Error('must not start')};
 try{
  for(const [i,search] of ['?shaderProfile=bad','?shaderProfile=','?shaderProfile='+GENERIC_OPAQUE_PROFILE+'&shaderProfile='+GENERIC_OPAQUE_PROFILE,'?shaderProfile=MODELKit-generic-opaque-v1'].entries()){
   const env=dom(search),e=id=>env.m.get(id);await import('../src/modelkit-page.js?invalidprofile-'+i);
   assert.match(e('backend').textContent,/no reconocido/);await e('start-3d').fire('click');assert.match(e('status').textContent,/no reconocido o duplicado/);assert.equal(window.modelkitInspector.build,null);assert.equal(env.glRequests,0);assert.equal(env.raf.size,0);assert.equal(e('start-3d').hidden,false);window.fire('pagehide');
  }
  assert.equal(creates,0);
 }finally{Renderer.createAsync=original;}
});

test('explicit profile compilation or preparation error is labeled without ordinary/2D fallback or draw',async()=>{
 const original=Renderer.createAsync;let creates=0,disposed=0;
 try{
  for(const [i,how] of ['compile','prepare'].entries()){
   const env=dom('?shaderProfile='+GENERIC_OPAQUE_PROFILE),e=id=>env.m.get(id);Renderer.createAsync=async(_c,o)=>{creates++;assert.equal(o.shaderProfile,GENERIC_OPAQUE_PROFILE);assertGenericOpaqueFrame(o.initialFrame);if(how==='compile')throw Error('shader compile refused');return {prepareFrameAsync(){throw Error('profile frame refused')},dispose(){disposed++},render(){throw Error('unexpected draw')}}};
   await import('../src/modelkit-page.js?profile-failure-'+i);await e('start-3d').fire('click');assert.match(e('status').textContent,/experimental ModelKit no disponible \(sin sustituir el raster\)/);assert.equal(e('start-3d').hidden,false);assert.equal(e('view').hidden,true);assert.equal(e('wire-view').hidden,true);assert.equal(env.raf.size,0);assert.equal(env.wireStrokes,0);window.fire('pagehide');
  }
  assert.equal(creates,2);assert.equal(disposed,1);
 }finally{Renderer.createAsync=original;}
});

test('explicit profile draw failure hides stale output, stops loop, retains retry button; no fallback draw',async()=>{
 const original=Renderer.createAsync,env=dom('?shaderProfile='+GENERIC_OPAQUE_PROFILE),e=id=>env.m.get(id);let draws=0,disposed=0;
 Renderer.createAsync=async()=>({prepareFrameAsync(){},render(){draws++;if(draws===2)throw Error('late frame refused')},dispose(){disposed++},clearMeshes(){}});
 try{
  await import('../src/modelkit-page.js?profile-late-frame');await e('start-3d').fire('click');env.flush();assert.equal(draws,1);assert.equal(e('view').hidden,false);
  e('zoom-in').onclick();env.flush();assert.equal(draws,2);assert.equal(disposed,1);assert.match(e('status').textContent,/detenido \(sin sustituir el raster\)/);assert.equal(e('view').hidden,true);assert.equal(e('wire-view').hidden,true);assert.equal(e('start-3d').hidden,false);assert.equal(env.wireStrokes,0);
  e('play').fire('click');e('zoom-in').onclick();assert.equal(env.raf.size,0);window.fire('pagehide');assert.equal(disposed,1);
 }finally{Renderer.createAsync=original;}
});

test('actual ModelKit page with real Renderer and mocked GL submits only requested fragment after click',async()=>{
 const original=Renderer.createAsync,sha=x=>createHash('sha256').update(x).digest('hex'),raw=rasterShaderSources(false).FRAGMENT;
 try{
  for(const [i,search] of ['', '?shaderProfile='+GENERIC_OPAQUE_PROFILE].entries()){
   const mock=recordingGL(),env=dom(search,mock.g),e=id=>env.m.get(id);
   Renderer.createAsync=async(canvas,o)=>{const r=await original.call(Renderer,canvas,{...o,yieldToMain:async()=>{}});mock.attach(r);return r;};
   await import('../src/modelkit-page.js?real-renderer-profile-entry-'+i);assert.equal(env.glRequests,0);assert.equal(mock.shaderSubmissions.length,0);assert.equal(window.modelkitInspector.build,null);
   await e('start-3d').fire('click');assert.equal(env.glRequests,1);assert.equal(mock.shaderSubmissions.length,6);assert.equal(mock.programLinks.length,3);assert.equal(mock.shaderSubmissions[1].hash,sha(search?genericOpaqueFragment(raw):raw));
   assert.equal(env.raf.size,1);mock.begin();env.flush();assert.ok(mock.finish().draws>0);assert.equal(mock.programLinks.length,3);assert.equal(e('wire-view').hidden,true);assert.equal(e('start-3d').hidden,true);window.fire('pagehide');
  }
 }finally{Renderer.createAsync=original;}
});
