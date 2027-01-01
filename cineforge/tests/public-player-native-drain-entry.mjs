/** Independent adversarial DOM/GL model. Delayed contamination is synthetic;
 * exact player entry, exact authored TRANSFER scene, actual Renderer and real
 * worker bridge plus independently pending native process; no real browser,
 * D3D11 driver or image measurement. */
import assert from 'node:assert/strict';
import fs from 'node:fs';import{pathToFileURL}from'node:url';import{resolve}from'node:path';
const root=resolve(process.argv[2]),mode=process.argv[3]??'queue';
const {fakeGL}=await import(pathToFileURL(root+'/tests/public-raster-init-gl.mjs'));
const {NodeFrameWorker}=await import(pathToFileURL(root+'/tests/frame-preparation-node-adapter.mjs'));
const {Renderer}=await import(pathToFileURL(root+'/src/renderer.js'));
const elements=new Map(),contexts=[],creation=[],renders=[],workers=[],rafs=new Map(),winEvents={},docEvents={},replacements=[];let serial=0;
// A single simulated native compiler process is shared by all contexts. Deleting
// program handles cannot clear its pending work, and loss of one context does not
// prove work in the process stopped. This is a conservative adversarial model,
// not a claim about a particular real browser or D3D11 driver's internals.
const nativePending=new Map(),nativeShaders=new Map(),overlaps=[],links=[],compiles=[];let driverReleased=false,holdResolve=null,coldHeld=false,coldReported=false,syntheticTime=0;
let partialHeld=false,submissionResolve=null;const submissionHold=new Promise(r=>submissionResolve=r);
const release=()=>{driverReleased=true;nativePending.clear();nativeShaders.clear();submissionResolve?.();holdResolve?.();};
const hold=new Promise(r=>holdResolve=r);
function makeDelayedGL(){
 const m=fakeGL();const context=contexts.length+1,link=m.g.linkProgram,param=m.g.getProgramParameter,del=m.g.deleteProgram,compile=m.g.compileShader;
 let unsafe=false,ordinal=0;
 m.g.compileShader=shader=>{
  const n=compiles.filter(x=>x.context===context).length+1;
  compiles.push({context,n,attempt:m.attempt});
  const older=[...nativePending.values(),...nativeShaders.values()].filter(x=>x.context!==context||x.attempt!==m.attempt);
  // Keep the baseline 1/3 reproduction at the first new link; the
  // partial-submission scenario detects native overlap even before link.
  if(mode==='partial'&&older.length){unsafe=true;overlaps.push({context,n,attempt:m.attempt,older:older.map(x=>({context:x.context,n:x.n,attempt:x.attempt}))});m.lose(true);}
  compile(shader);nativeShaders.set(shader,{context,n,attempt:m.attempt});
 };
 m.g.linkProgram=p=>{
  const n=++ordinal;links.push({context,n,attempt:m.attempt});
  const older=[...nativePending.values()].filter(x=>x.context!==context||x.attempt!==m.attempt);
  if(older.length){unsafe=true;overlaps.push({context,n,attempt:m.attempt,older:older.map(x=>({context:x.context,n:x.n,attempt:x.attempt}))});m.lose(true);}
  link(p);
  nativePending.set(p,{context,n,attempt:m.attempt});
 };
 m.g.getProgramParameter=(p,k)=>{
  if(k===m.g.COMPLETION_STATUS_KHR){
   const rec=nativePending.get(p);
   m.complete(driverReleased||!rec||rec.attempt!==1||(mode!=='partial'&&rec.n===1));
   const v=param(p,k);if(v){nativePending.delete(p);for(const sh of p.attached)nativeShaders.delete(sh);}return v;
  }
  return param(p,k);
 };
 // Native jobs survive deletion of the GL handle.
 m.g.deleteProgram=p=>del(p);
 Object.assign(m,{unsafe:()=>unsafe,context});
 contexts.push(m);return m;
}
class Elem{
 constructor(tag='DIV'){this.tagName=tag.toUpperCase();this.value='';this.attrs={};this.children=[];this.dataset={};this.events=new Map();this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.hidden=false;this.textContent='';this.width=300;this.height=150;this.driver=null;this.parentNode={replaceChild:(replacement,old)=>old.replaceWith(replacement)};}
 append(...items){this.children.push(...items)}replaceChildren(...items){this.children=items;}
 addEventListener(k,f,opts){if(!this.events.has(k))this.events.set(k,[]);this.events.get(k).push(f);if(opts?.signal)opts.signal.addEventListener('abort',()=>this.removeEventListener(k,f),{once:true});}
 removeEventListener(k,f){const list=this.events.get(k);if(list)this.events.set(k,list.filter(x=>x!==f));}
 emit(k,fields={}){const e={target:this,currentTarget:this,preventDefault(){},...fields};for(const fn of [...(this.events.get(k)??[])])fn(e);}
 click(){this.emit('click')}
 setAttribute(k,v){this.attrs[k]=String(v);if(k==='id')this.id=String(v);}getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}
 get attributes(){return Object.entries(this.attrs).map(([name,value])=>({name,value}));}
 pause(){}load(){}focus(){}querySelector(){return new Elem()}
 getBoundingClientRect(){return {left:0,top:0,width:640,height:360}}setPointerCapture(){}releasePointerCapture(){}
 getContext(name){if(name==='2d')return{drawImage(){}};assert.equal(name,'webgl2');assert.equal(this.tagName,'CANVAS');this.driver??=makeDelayedGL();return this.driver.canvas.getContext(name);}
 cloneNode(){const n=new Elem(this.tagName);Object.assign(n,{id:this.id,className:this.className,width:this.width,height:this.height,attrs:{...this.attrs},dataset:{...this.dataset},hidden:this.hidden});return n;}
 replaceWith(n){assert.equal(this.id,'canvas');assert.equal(n.id,'canvas');elements.set(this.id,n);replacements.push([this,n]);}
 get isConnected(){return elements.get(this.id)===this;}
}
const el=id=>{if(!elements.has(id)){const e=new Elem(id==='canvas'?'CANVAS':'DIV');e.id=id;elements.set(id,e);}return elements.get(id)};
const html=fs.readFileSync(root+'/index.html','utf8');for(const m of html.matchAll(/\bid="([^"]+)"/g))el(m[1]);
for(const x of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=x[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||x[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)el(x[1]).value=match[1];}
el('parameter-panel').replaceChildren=undefined; // UI form mechanics outside this harness
const q='?film=transfer&t=0.3&view=free&quality=draft&w=640&h=360';globalThis.location={search:q,href:'https://e.test/'+q};globalThis.history={state:null,replaceState(_s,_t,href){location.href=href;location.search=new URL(href).search;}};
globalThis.document={body:new Elem(),getElementById:id=>{assert.ok(elements.has(id),'missing DOM '+id);return el(id)},querySelector:()=>new Elem(),addEventListener(k,f){docEvents[k]=f;},createElement:tag=>new Elem(tag),hidden:false};
globalThis.window={addEventListener(k,f){winEvents[k]=f;},devicePixelRatio:1};globalThis.cancelAnimationFrame=x=>rafs.delete(x);globalThis.requestAnimationFrame=fn=>{rafs.set(++serial,fn);return serial;};globalThis.ResizeObserver=class{observe(){}};
globalThis.Image=class{set src(s){this._src=s;}get src(){return this._src}};globalThis.BroadcastChannel=class{addEventListener(){}};globalThis.fetch=async()=>({ok:false});
globalThis.Worker=class extends NodeFrameWorker{constructor(url){super(url);workers.push(this);this.disposed=false;}terminate(){this.disposed=true;return super.terminate();}};
const actualNow=Date.now,actualCreate=Renderer.createAsync,actualRender=Renderer.prototype.render;
Date.now=()=>syntheticTime;
Renderer.createAsync=async function(canvas,opts={}){
 const n=creation.length+1;const rec={canvas,n,state:'pending',timeout:opts.maxWaitMs??60000};creation.push(rec);
 // Player may have probed GL before this call, but no shaders are started yet.
 const gl=canvas.getContext('webgl2');assert.equal(canvas.driver.g,gl);canvas.driver.attempt=n;
 const status=opts.onStatus;
 const yieldToMain=async ms=>{
  if(n!==1)return;
  if(mode==='partial'&&ms===0&&!partialHeld&&compiles.length===1){partialHeld=true;await submissionHold;return;}
  if(ms!==8&&ms!==50)return;
  coldHeld=true;
  if(mode==='timeout'){
   await hold;syntheticTime=240001;await new Promise(r=>setTimeout(r,5));return;
  }
  await hold;await new Promise(r=>setTimeout(r,1));
 };
 try{
 const r=await actualCreate.call(this,canvas,{...opts,onStatus:e=>{if(n===1&&e.completed===1&&e.total===3)coldReported=true;status?.(e)},yieldToMain});
 rec.state='resolved';return r;
 }catch(e){rec.state='rejected';rec.error=e.message;throw e;}
};
Renderer.prototype.render=function(frame,opts){const rec={canvas:this.canvas,pose:frame.time,quality:opts.quality,eye:frame.camera.eye.slice(),ok:false};renders.push(rec);const r=actualRender.call(this,frame,opts);rec.ok=true;return r;};
const originalError=console.error,expectedErrors=[];console.error=(e,...rest)=>{expectedErrors.push(String(e?.message??e));};
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),wait=async(fn,label)=>{for(let i=0;i<2000;i++){if(fn())return;await sleep(5);}throw Error('timeout '+label+' '+JSON.stringify({states:creation.map(x=>x.state),r:renders.map(x=>x.ok)}));};
const tick=()=>{for(const [id,f] of [...rafs]){rafs.delete(id);f(performance.now());}};
try{
 await import(pathToFileURL(root+'/src/player.js'));const p=window.cineforge;assert(p);assert.equal(p.state.mode,'pending');assert.equal(contexts.length,0);assert.equal(creation.length,0);
 const old=p.getCanvas(),pending=p.loadPreview();
 if(mode==='partial'){
  await wait(()=>partialHeld,'first vertex shader submitted before program link');
  assert.equal(links.length,0);assert.equal(nativeShaders.size,1);
 }else{
  await wait(()=>coldHeld&&coldReported,'first cold group held at 1/3');assert.equal(nativePending.size,2);assert.equal(links.length,3);
 }
 assert.equal(p.state.mode,'loading');assert.equal(renders.length,0);
 const cancelStart=performance.now();
 el('retry-live').click();
 assert.equal(p.state.mode,'pending');assert.equal(await pending,false);
 const cancelMs=performance.now()-cancelStart;assert(cancelMs<500,'UI cancel must be prompt');
 const clickRetry=()=>{el('retry-live').click();assert.equal(p.state.mode,'loading');};
 if(mode==='partial'){
  submissionResolve();await wait(()=>coldHeld,'abandoned current program reaches KHR drain');
  assert.equal(links.length,1,'finish current transaction but do not submit remaining group');
  assert.equal(compiles.length,2,'only vertex plus fragment for already-started program');
  assert.equal(nativePending.size,1);assert.equal(nativeShaders.size,2);
 }
 if(mode==='baseline'){
  // Let the canceled JavaScript compiler run its finally block and delete
  // all handles; independently pending native jobs remain.
  holdResolve();await wait(()=>old.driver.snapshot().deletedPrograms===3,'old JavaScript cleanup completed');
  assert.equal(nativePending.size,2);assert.equal(nativeShaders.size,4);
 }
 clickRetry();
 if(mode==='baseline'){
  await wait(()=>overlaps.length>0,'overlap reproduces immediate cold retry');
  assert.equal(creation.length,2);
  assert.equal(await wait(()=>p.state.mode==='fallback','context lost fallback'),undefined);
  assert.equal(renders.length,0);assert.equal(old.driver.snapshot().draws,0);
  assert(nativePending.size>=2,'first native jobs outlive JS cleanup');
  release();
 }else{
  // Worker startup is real and may take a little while: require no native
  // submissions throughout a period much larger than the normal prep time.
  await sleep(600);
  assert.equal(overlaps.length,0,'new native work before old group completion');
  assert.equal(links.length,mode==='partial'?1:3,'no new link submissions while prior group pending');assert.equal(contexts.length,1,'no new context probe while prior group pending');assert.equal(creation.length,1,'no new renderer while prior group pending');assert.equal(p.getCanvas(),old);
  assert.equal(p.state.mode,'loading','explicit retry is waiting');assert.match(el('stats').textContent,/compilación gráfica anterior/i);
  assert.equal(el('retry-live').textContent,'Cancelar carga');
  assert.equal(renders.length,0);
  if(mode==='queue-cancel'){
   el('retry-live').click();assert.equal(p.state.mode,'pending');
   release();await sleep(250);
   assert.equal(links.length,3);assert.equal(renders.length,0);assert.equal(p.state.mode,'pending');
   clickRetry();await wait(()=>p.state.mode==='live','explicit retry after draining');
  }else if(mode==='queue-switch'){
   const switched=p.select('kinema');assert.equal(p.state.film.id,'kinema');
   await sleep(600);assert.equal(links.length,3);
   release();assert.equal(await switched,true);assert.equal(p.state.mode,'live');assert.equal(p.state.film.id,'kinema');
  }else if(mode==='timeout'){
   // No driver release: only allow the first host polling clock to hit its
   // deadline. JS cleanup does not establish that the driver jobs stopped.
   holdResolve();await sleep(250);assert.notEqual(p.state.mode,'live','hard deadline cannot display stale work');
   assert.equal(nativePending.size,2);
   assert.equal(links.length,3);assert.equal(overlaps.length,0);assert.equal(renders.length,0);
   if(p.state.mode==='loading')el('retry-live').click();
   el('retry-live').click();await sleep(250);assert.equal(links.length,3,'retry after unknown terminal work must not submit');
   assert.equal(renders.length,0);
  }else if(mode==='loss'){
   old.driver.lose(true);old.emit('webglcontextlost');holdResolve();
   await sleep(250);assert.notEqual(p.state.mode,'live');
   if(p.state.mode==='loading')el('retry-live').click();
   el('retry-live').click();await sleep(400);
   old.driver.lose(false);old.emit('webglcontextrestored');await sleep(150);
   assert.equal(links.length,3,'loss/restore is not proof of native completion');assert.equal(overlaps.length,0);assert.equal(renders.length,0);
   assert.notEqual(p.state.mode,'live');assert.match(p.state.liveFailure,/Cierra y vuelve a abrir esta pestaña|cierra.*pestaña/i);
  }else{
   release();await wait(()=>p.state.mode==='live','queued explicit retry drains safely');
  }
  if(['queue','queue-cancel','queue-switch','partial'].includes(mode)){
   assert.equal(overlaps.length,0);assert.equal(renders.length,1);assert.equal(old.driver.snapshot().draws,0);
   assert.equal(renders[0].pose,mode==='queue-switch'?0:.3);assert.equal(renders[0].ok,true);
   assert.equal(p.state.projectCursor,mode==='queue-switch'?0:.3);
   assert.equal(p.state.mode,'live');assert.equal(nativePending.size,0);assert.equal(nativeShaders.size,0);
  }
 }
 winEvents.pagehide?.();for(const w of workers)assert(w.disposed);
 console.log(JSON.stringify({mode,cancelMs,coldReported,overlaps,links,compiles,pending:nativePending.size,pendingShaders:nativeShaders.size,states:creation.map(x=>({n:x.n,state:x.state,error:x.error})),renders:renders.map(x=>({pose:x.pose,ok:x.ok})),contexts:contexts.map(x=>({context:x.context,counts:x.snapshot()})),expectedErrors}));
}finally{console.error=originalError;release();Date.now=actualNow;Renderer.createAsync=actualCreate;Renderer.prototype.render=actualRender;for(const w of workers)if(!w.disposed)w.terminate();}
