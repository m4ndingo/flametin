import {strict as assert} from 'node:assert';
import fs from 'node:fs';import {registerHooks} from 'node:module';import {pathToFileURL} from 'node:url';import {resolve} from 'node:path';
import {NodeFrameWorker} from './frame-preparation-node-adapter.mjs';
const root=resolve(process.argv[2]),mode=process.argv[3],query=mode==='local'?'?w=480&h=270':mode==='unknown'?'?film=external&module=external.js&t=1.48&w=480&h=270':mode==='export'?'?film=alta&ui=0&t=2.345&w=480&h=270':mode==='play'?'?film=alta&play=1&t=2.345&w=480&h=270':'?film=one&module=one.js&t=1.48&w=480&h=270';
const elts=new Map(),draws=[],raf=new Map(),observers=[],imports=[],workers=[],posts=[],events={};let created=0,id=0;
class Elem{constructor(tag){this.tagName=tag;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.hidden=false;this.textContent='';this.width=300;this.height=150;}append(...items){this.children.push(...items)}addEventListener(k,f){this.events[k]=f}setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}pause(){}load(){}getBoundingClientRect(){return {left:0,width:480,height:270}}focus(){}querySelector(){return new Elem()}}
const el=id=>{if(!elts.has(id))elts.set(id,new Elem());return elts.get(id)};
for(const m of fs.readFileSync(root+'/index.html','utf8').matchAll(/\bid="([^"]+)"/g))el(m[1]);
el('project-study-list').replaceChildren=function(...items){this.children=items;};
globalThis.location={search:query,href:'https://e.test/'+query};globalThis.history={state:null,replaceState(_s,_t,href){location.href=href;location.search=new URL(href).search;}};
globalThis.document={body:new Elem(),getElementById:id=>{assert.ok(elts.has(id),id);return el(id)},querySelector:()=>new Elem(),addEventListener(){},createElement:tag=>new Elem(tag)};
globalThis.window={addEventListener(k,f){events[k]=f;},devicePixelRatio:1};globalThis.cancelAnimationFrame=x=>raf.delete(x);globalThis.requestAnimationFrame=fn=>{raf.set(++id,fn);return id;};globalThis.ResizeObserver=class{constructor(cb){observers.push(cb)}observe(){}};
globalThis.Image=class{set src(s){this._src=s;}get src(){return this._src}};globalThis.BroadcastChannel=class{addEventListener(){}};globalThis.fetch=async()=>({ok:false});
globalThis.Worker=class extends NodeFrameWorker{constructor(url){super(url);workers.push(this);this.disposed=false;}postMessage(message){posts.push({worker:workers.indexOf(this),kind:message.kind,time:message.time});super.postMessage(message);}terminate(){this.disposed=true;return super.terminate();}};
globalThis.__startupMock=class{static async createAsync(canvas,{signal}){created++;return new this(canvas,signal);}constructor(canvas,signal){this.canvas=canvas;this.signal=signal;}async prepareFrameAsync(frame,{signal}){assert.equal(signal,this.signal);}render(frame){assert.ok(!this.signal?.aborted);draws.push({time:frame.time,objects:frame.objects.length});return{};}clearMeshes(){}dispose(){}};
const hook=registerHooks({resolve(specifier,ctx,next){if(ctx.parentURL?.endsWith('/src/player.js')&&specifier==='./renderer.js')return{url:'data:text/javascript,export const Renderer=globalThis.__startupMock',shortCircuit:true};if(ctx.parentURL?.endsWith('/src/project-catalog.js')&&specifier.startsWith('../examples/')&&!['../examples/films.js','../examples/research-catalog.js','../examples/local-projects.js'].includes(specifier))imports.push(specifier);return next(specifier,ctx);}});
const delay=ms=>new Promise(r=>setTimeout(r,ms)),wait=async(fn,label)=>{for(let i=0;i<1000;i++){if(fn())return;await delay(5);}throw Error('timeout '+label);};
const tick=now=>{for(const [k,f] of [...raf]){raf.delete(k);f(now)}};
try{
 await import(pathToFileURL(root+'/src/player.js'));const p=window.cineforge;
 if(!['export','play'].includes(mode)){
  assert.equal(p.state.mode,'pending');assert.equal(workers.length,0);assert.equal(created,0);assert.deepEqual(imports,[]);
  if(mode==='local')assert.equal(p.state.film.id,'missing');
  if(mode==='unknown')assert.equal(new URL(el('project-gpu-link').attrs.href,'https://e.test').searchParams.get('module'),'external.js');
  assert.equal(await p.loadPreview(),true);
 }else await wait(()=>p.ready,'auto ready');
 if(mode==='local'){
  assert.equal(p.state.film.id,'two');assert.equal(p.state.time,2.7);assert.equal(draws[0].time,2.7);assert.equal(workers.length,1);assert.deepEqual(imports,[]);assert.equal(p.state.cpuPreparation.mode,'worker');
  assert.equal(new URL(el('project-gpu-link').attrs.href,'https://e.test').searchParams.get('module'),'two.js');
 }else if(mode==='unknown'){
  assert.equal(p.state.film.id,'external');assert.equal(p.state.time,1.48);assert.equal(draws[0].time,1.48);assert.equal(workers.length,0);assert.deepEqual(imports,['../examples/external.js']);assert.equal(p.state.cpuPreparation.mode,'main');
 }else if(mode==='export'){
  assert.equal(workers.length,0);assert.equal(typeof p.state.film.frame,'function');assert.equal(p.setTime(2.4),true);assert.equal(draws.at(-1).time,2.4);
 }else if(mode==='play'){
  assert.equal(workers.length,1);assert.equal(p.state.playing,true);tick(100);tick(120);await wait(()=>p.state.cpuPreparation.displayedTime>2.345,'playback');p.pause();
 }else{
  assert.equal(workers.length,1);assert.equal(draws[0].time,1.48);assert.deepEqual(imports,[]);
  const a=p.setTime(1.51),b=p.setTime(1.54),c=p.setTime(1.56);assert.deepEqual(await Promise.all([a,b,c]),[false,false,true]);assert.equal(draws.at(-1).time,1.56);assert.equal(draws.filter(d=>d.time===1.51||d.time===1.54).length,0);
  el('film-select').events.change({target:{value:'alta'}});assert.equal(workers[0].disposed,true);await p.loadPreview();assert.equal(draws.at(-1).time,0);
 }
 events.pagehide?.();for(const w of workers)assert.equal(w.disposed,true);
 console.log(JSON.stringify({mode,film:p.state.film.id,time:p.state.time,draws,workers:workers.length,posts,imports}));
}finally{for(const w of workers)if(!w.disposed)w.terminate();hook.deregister();}
