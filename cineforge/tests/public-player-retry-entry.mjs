/** Independent adversarial DOM/GL model. Delayed contamination is synthetic;
 * exact player entry, exact authored TRANSFER scene, actual Renderer and real
 * worker bridge; no real browser, D3D11 driver or image measurement. */
import assert from 'node:assert/strict';
import fs from 'node:fs';import{pathToFileURL}from'node:url';import{resolve}from'node:path';
const root=resolve(process.argv[2]),mode=process.argv[3]??'candidate';
const {fakeGL}=await import(pathToFileURL(root+'/tests/public-raster-init-gl.mjs'));
const {NodeFrameWorker}=await import(pathToFileURL(root+'/tests/frame-preparation-node-adapter.mjs'));
const {Renderer}=await import(pathToFileURL(root+'/src/renderer.js'));
const elements=new Map(),contexts=[],creation=[],renders=[],workers=[],rafs=new Map(),winEvents={},docEvents={},replacements=[];let serial=0;
function makeDelayedGL(){const m=fakeGL();let delayed=false,raised=false,errors=[];const del=m.g.deleteProgram,upload=m.g.bufferData;
 m.g.deleteProgram=p=>{if(!p.complete)delayed=true;del(p);};
 m.g.bufferData=(...args)=>{if(delayed&&!raised){raised=true;errors.push(0x0501);}return upload(...args);};m.g.getError=()=>errors.shift()??0;
 const rec={...m,delayed:()=>delayed,raised:()=>raised};contexts.push(rec);return rec;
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
let syntheticTime=0;const actualNow=Date.now,actualCreate=Renderer.createAsync,actualRender=Renderer.prototype.render;Date.now=()=>syntheticTime;let done,warningSeen=false,holdResolve=null,expectedFilm='transfer';const hold=new Promise(r=>holdResolve=r);
Renderer.createAsync=async function(canvas,opts={}){
 const n=creation.length+1;const rec={canvas,n,state:'pending',timeout:opts.maxWaitMs??60000};creation.push(rec);
 const gl=canvas.getContext('webgl2');assert.equal(canvas.driver.g,gl);canvas.driver.complete(n!==1);
 try{const r=await actualCreate.call(this,canvas,{...opts,yieldToMain:async ms=>{if((ms!==8&&ms!==50)||n!==1)return;
  if(mode==='slow'||mode==='cancel'||mode==='loss'){
   if(syntheticTime>=60000){assert.match(el('stats').textContent,/Compilación gráfica lenta \(60 s; límite 240 s por grupo\)/);assert.equal(el('retry-live').textContent,'Cancelar carga');warningSeen=true;
    if(mode==='cancel'||mode==='loss'){await hold;canvas.driver.complete(true);return;}}
   syntheticTime+=10_000;if(mode==='slow'&&syntheticTime>=70_000)canvas.driver.complete(true);
  }else if(mode==='candidate'){
   if(syntheticTime<rec.timeout){syntheticTime+=Math.max(1,rec.timeout);return;}
   await hold;canvas.driver.complete(true);
  }else syntheticTime+=Math.max(1,rec.timeout);
 }});rec.state='resolved';return r;}
 catch(e){rec.state='rejected';rec.error=e.message;throw e;}
};
Renderer.prototype.render=function(frame,opts){const rec={canvas:this.canvas,pose:frame.time,quality:opts.quality,eye:frame.camera.eye.slice(),ok:false};renders.push(rec);const r=actualRender.call(this,frame,opts);rec.ok=true;return r;};
const originalError=console.error,expectedErrors=[];console.error=(e,...rest)=>{if(/compilación GLSL sigue pendiente|WebGL2 subida de mallas y preparación de sombras: GL_INVALID_VALUE/.test(String(e?.message??e))){expectedErrors.push(String(e?.message??e));return;}originalError(e,...rest);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),wait=async(fn,label)=>{for(let i=0;i<2000;i++){if(fn())return;await sleep(5);}throw Error('timeout '+label+' '+JSON.stringify({states:creation.map(x=>x.state),r:renders.map(x=>x.ok)}));};
const tick=()=>{for(const [id,f] of [...rafs]){rafs.delete(id);f(performance.now());}};
try{
 await import(pathToFileURL(root+'/src/player.js'));const p=window.cineforge;assert(p);assert.equal(p.state.mode,'pending');assert.equal(contexts.length,0);assert.equal(creation.length,0);
 const old=p.getCanvas();
 const clickRetryBehindDrain=async()=>{
  el('retry-live').click();assert.equal(p.state.mode,'loading');await sleep(250);
  assert.equal(creation.length,1,'no new renderer while the native group remains pending');
  assert.equal(renders.length,0,'no stale first frame');assert.equal(el('retry-live').textContent,'Cancelar carga');
  holdResolve();return wait(()=>p.state.mode==='live'||p.state.mode==='fallback','queued retry finished').then(()=>p.state.mode==='live');
 };
 const clickRetry=async()=>{el('retry-live').click();assert.equal(p.state.mode,'loading');await wait(()=>p.state.mode==='live'||p.state.mode==='fallback','explicit retry');return p.state.mode==='live';};
 if(mode==='slow'){
  assert.equal(await p.loadPreview(),true);assert(warningSeen);assert.equal(syntheticTime,70000);assert.equal(creation.length,1);assert.equal(creation[0].timeout,240000);assert.equal(p.getCanvas(),old);assert.equal(replacements.length,0);assert.equal(renders.length,1);assert.equal(p.state.mode,'live');assert.equal(old.driver.snapshot().links,3);assert.equal(old.driver.snapshot().deletedPrograms,0);
 }else if(mode==='cancel'||mode==='loss'){
  const pending=p.loadPreview();await wait(()=>warningSeen,'soft warning at 60s');assert.equal(p.state.mode,'loading');assert.equal(renders.length,0);assert.equal(p.getCanvas(),old);assert.equal(creation.length,1);
  if(mode==='loss'){
   old.driver.lose(true);old.emit('webglcontextlost');assert.equal(await pending,false);assert.equal(p.state.mode,'fallback');
   holdResolve();await wait(()=>creation[0].state==='rejected','lost native context settles as uncertain');
   old.driver.lose(false);old.emit('webglcontextrestored');await sleep(20);
   assert.equal(creation.length,1,'tainted restored context must await explicit retry');assert.equal(p.state.mode,'fallback');
   assert.equal(await clickRetry(),false);assert.equal(creation.length,1,'lost context cannot certify native compiler completion');
   assert.match(p.state.liveFailure,/Cierra y vuelve a abrir esta pestaña/i);
   assert.equal(renders.length,0);assert.equal(old.driver.snapshot().draws,0);
  }else{
   el('retry-live').click();assert.equal(await pending,false);assert.equal(p.state.mode,'pending');
   assert.equal(await clickRetryBehindDrain(),true);assert.equal(creation.length,2);assert.notEqual(p.getCanvas(),old);assert.equal(replacements.length,1);assert.equal(renders.length,1);assert.equal(p.state.mode,'live');const newCanvas=p.getCanvas();
   await wait(()=>old.driver.snapshot().deletedPrograms===3,'old pending programs released');assert.equal(old.driver.snapshot().draws,0);assert.equal(old.driver.raised(),false);old.emit('webglcontextlost');old.emit('webglcontextrestored');assert.equal(p.state.mode,'live');assert.equal(p.getCanvas(),newCanvas);assert.equal(renders.length,1);
  }
 }else{
 assert.equal(await p.loadPreview(),false);assert.equal(p.state.mode,'fallback');assert.match(p.state.liveFailure,/compilación GLSL sigue pendiente/);assert.equal(old.driver.snapshot().linkStatus,0);
 const retry=await (mode==='candidate'?clickRetryBehindDrain():clickRetry());
 if(mode==='baseline'){assert.equal(retry,false);assert.equal(p.getCanvas(),old);assert.match(p.state.liveFailure,/WebGL2 subida de mallas y preparación de sombras: GL_INVALID_VALUE/);assert(old.driver.raised());assert.equal(await clickRetry(),true);assert.equal(p.getCanvas(),old);}
 else {assert.equal(retry,true);assert.notEqual(p.getCanvas(),old);assert.notEqual(p.getCanvas().driver,old.driver);assert.equal(old.driver.raised(),false);assert.equal(creation.length,2);const active=p.getCanvas();assert.equal(el('canvas'),active);const before=p.state.time;old.emit('webglcontextlost');old.emit('webglcontextrestored');assert.equal(p.state.mode,'live');assert.equal(p.state.time,before);assert.equal(p.getCanvas(),active);assert(p.ready);
  const z=p.state.orbit.zoom,yaw=p.state.orbit.yaw;old.emit('wheel',{deltaY:-300});assert.equal(p.state.orbit.zoom,z,'detached wheel cannot mutate live camera');active.emit('wheel',{deltaY:-220});assert.notEqual(p.state.orbit.zoom,z);active.emit('pointerdown',{pointerId:11,pointerType:'mouse',button:0,clientX:10,clientY:20});active.emit('pointermove',{pointerId:11,clientX:34,clientY:28});active.emit('pointerup',{pointerId:11});assert.notEqual(p.state.orbit.yaw,yaw);tick();await wait(()=>renders.filter(x=>x.ok).length>=2,'updated orbit draw');
  assert.equal(p.state.film.id,'transfer');assert.equal(p.state.projectCursor,.3);
  el('camera-pan').emit('click');assert.equal(p.state.cameraTool,'pan');active.emit('pointerdown',{pointerId:12,pointerType:'mouse',button:0,clientX:10,clientY:20});active.emit('pointermove',{pointerId:12,clientX:35,clientY:32});active.emit('pointerup',{pointerId:12});assert(p.state.orbit.pan.some(x=>x!==0));tick();await wait(()=>renders.filter(x=>x.ok).length>=3,'updated pan draw');active.emit('dblclick');assert.deepEqual(p.state.orbit,{yaw:0,pitch:0,zoom:1,pan:[0,0,0]});tick();await wait(()=>renders.filter(x=>x.ok).length>=4,'reset draw');
  assert.equal(await p.setTime(.34),true);assert.equal(renders.at(-1).pose,.34);assert.equal(creation.length,2);
  assert.equal(await p.select('kinema'),true);expectedFilm='kinema';assert.equal(p.state.film.id,expectedFilm);assert.equal(p.getCanvas(),active,'healthy project switch must not replace canvas');assert.equal(contexts.length,2);assert.equal(replacements.length,1);assert.equal(creation.length,3);assert.equal(renders.at(-1).pose,0);
 }
 }
 assert.equal(p.state.mode,mode==='loss'?'fallback':'live');assert.equal(p.state.film.id,expectedFilm);assert.equal(creation.filter(x=>x.state==='resolved').length,mode==='loss'?0:['baseline','candidate'].includes(mode)?2:1);done={mode,film:expectedFilm,expectedErrors,warningSeen,syntheticTime,creation:creation.map(x=>({n:x.n,state:x.state,error:x.error,timeout:x.timeout})),renders:renders.map(x=>({pose:x.pose,quality:x.quality,ok:x.ok})),contexts:contexts.map(x=>({delayed:x.delayed(),raised:x.raised(),counts:x.snapshot()})),replacements:replacements.length,workers:workers.length};
 winEvents.pagehide?.();for(const w of workers)assert(w.disposed);console.log(JSON.stringify(done));
}finally{console.error=originalError;holdResolve?.();Date.now=actualNow;Renderer.createAsync=actualCreate;Renderer.prototype.render=actualRender;for(const w of workers)if(!w.disposed)w.terminate();}
