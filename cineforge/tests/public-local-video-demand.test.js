import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {registerHooks} from 'node:module';

// Real public entry and HTML. Mock only unrelated graphics and the async local
// records boundary; the storage module itself is covered in storage tests.
const html=await fs.readFile(new URL('../index.html',import.meta.url),'utf8');
const cases=new Map();let sequence=0,active=null;
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function deferred(){let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};}
class Elem{
 constructor(id){this.id=id;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.hidden=true;this.disabled=false;this.checked=false;this.textContent='';this.width=300;this.height=150;}
 append(...items){this.children.push(...items);}addEventListener(k,f){this.events[k]=f;}setAttribute(k,v){this.attrs[k]=String(v);}getAttribute(k){return this.attrs[k];}removeAttribute(k){delete this.attrs[k];if(k==='src'||k==='href')delete this[k];}pause(){}load(){}scrollIntoView(){}getBoundingClientRect(){return {left:0,width:480,height:270};}focus(){}querySelector(){return new Elem();}
}
function setup(query,c){
 const elems=new Map(),e=id=>{if(!elems.has(id))elems.set(id,new Elem(id));return elems.get(id);};
 for(const m of html.matchAll(/\bid="([^"]+)"/g))e(m[1]);e('project-study-list').replaceChildren=(...items)=>{e('project-study-list').children=items;};
 for(const m of html.matchAll(/<select\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){const match=m[2].match(/<option\b[^>]*value="([^"]+)"[^>]*selected/)||m[2].match(/<option\b[^>]*value="([^"]+)"/);if(match)e(m[1]).value=match[1];}
 e('local-render-video').load=()=>{c.mediaLoads++;};e('local-render-panel').scrollIntoView=()=>{c.scrolls++;};const events={},channels={};let raf=0;
 globalThis.location={search:query,href:'https://example.test/'+query};globalThis.history={state:null,replaceState(_s,_t,href){location.href=href;location.search=new URL(href).search;}};
 globalThis.document={body:new Elem(),baseURI:'https://example.test/',getElementById:id=>{assert.ok(elems.has(id),'missing public HTML id '+id);return e(id);},querySelector:()=>new Elem(),addEventListener(){},createElement:()=>new Elem()};
 globalThis.window={addEventListener(k,f){events[k]=f;},devicePixelRatio:1};globalThis.cancelAnimationFrame=()=>{};globalThis.requestAnimationFrame=()=>++raf;globalThis.ResizeObserver=class{observe(){}};
 globalThis.Image=class{set src(s){this._src=s;}get src(){return this._src;}};globalThis.BroadcastChannel=class{constructor(name){this.name=name;}addEventListener(k,f){if(this.name==='cineforge-local-renders')channels[k]=f;}};globalThis.fetch=async()=>({ok:false});globalThis.confirm=()=>{c.confirmations++;return true;};
 URL.createObjectURL=blob=>{const url='blob:public-webm/'+c.id+'/'+c.urls.length;c.urls.push({url,blob});return url;};URL.revokeObjectURL=url=>{c.revoked.push(url);};
 return {el:e,events,channels};
}
const old={url:URL.createObjectURL,revoke:URL.revokeObjectURL};
globalThis.__publicSavedWebm=cases;
const hook=registerHooks({resolve(specifier,ctx,next){const m=ctx.parentURL?.match(/\/src\/player\.js\?local-webm-public=(\d+)$/);if(!m)return next(specifier,ctx);const id=Number(m[1]);if(specifier==='./local-renders.js')return {url:'data:text/javascript,'+encodeURIComponent(`export const {getLatestRenderMetadata,getLatestRender,deleteLatestRender}=globalThis.__publicSavedWebm.get(${id}).storage;`),shortCircuit:true};if(specifier==='./renderer.js')return {url:'data:text/javascript,'+encodeURIComponent(`const c=globalThis.__publicSavedWebm.get(${id});export class Renderer{constructor(){c.renderers++;}render(){return {}}clearMeshes(){}dispose(){}}`),shortCircuit:true};return next(specifier,ctx);}});
async function wait(c,fn,label){for(let i=0;i<350;i++){if(fn())return;await delay(5);}throw Error('timed out '+label+': '+JSON.stringify(c.calls));}
async function launch({direct=false,exportMode=false,empty=false}={}){
 if(active)await close(active);const id=++sequence,records=new Map(),calls=[];let serial=0;
 const c={id,records,calls,urls:[],revoked:[],mediaLoads:0,scrolls:0,confirmations:0,renderers:0,payloadGate:null,deleteGate:null,metaError:false};cases.set(id,c);active=c;
 c.put=(film,label)=>{const blob=new Blob([label],{type:'video/webm'}),metadata={projectId:film,format:'webm',filename:label+'.webm',createdAt:new Date(++serial).toISOString(),size:blob.size,start:0,duration:1,width:480,height:270,fps:24,samples:4,frameCount:24};records.set(film,{blob,metadata});};if(!empty)c.put('kinema','one');c.put('transfer','other');
 c.storage={async getLatestRenderMetadata(film){calls.push(['metadata',film]);if(c.metaError)throw Error('metadata unavailable');return records.get(film)?.metadata??null;},async getLatestRender(film){calls.push(['payload',film]);if(c.payloadGate)await c.payloadGate.promise;return records.get(film)??null;},async deleteLatestRender(film){calls.push(['delete',film]);if(c.deleteGate){const g=c.deleteGate;if(g.commitFirst)records.delete(film);await g.promise;if(!g.commitFirst)records.delete(film);return true;}return records.delete(film);}};
 const query='?film=kinema&t=2.345&quality=draft'+(direct?'&rendered=1':exportMode?'&ui=0':'');c.ui=setup(query,c);await import('../src/player.js?local-webm-public='+id);c.p=window.cineforge;await wait(c,()=>c.p.state.film?.id==='kinema','selected public film');return c;
}
async function close(c){c.ui.events.pagehide?.();c.payloadGate?.resolve();c.deleteGate?.resolve();await delay(10);if(active===c)active=null;}
const requests=(c,kind)=>c.calls.filter(x=>x[0]===kind).length;
const focus=c=>c.ui.events.focus();const notify=(c,id='kinema')=>c.ui.channels.message({data:{projectId:id}});
const select=(c,id)=>c.ui.el('film-select').events.change({target:{value:id}});
const watch=c=>c.ui.el('local-render-watch').events.click();const remove=c=>c.ui.el('local-render-delete').events.click();
const visible=(c,id)=>!c.ui.el(id).hidden;
function assertNoPayload(c){assert.equal(requests(c,'payload'),0);assert.equal(c.urls.length,0);assert.equal(c.mediaLoads,0);}

test('ordinary public saved WebM is metadata-first; explicit watch, replacement, focus and stale selection',async()=>{
 const c=await launch();try{
  await wait(c,()=>visible(c,'local-render-panel'),'metadata panel');assert.deepEqual(c.calls,[['metadata','kinema']]);assertNoPayload(c);assert.equal(c.renderers,0);assert(visible(c,'local-render-watch'));assert(!visible(c,'local-render-video'));assert(!visible(c,'local-render-download'));
  await focus(c);notify(c);await delay(15);assertNoPayload(c);
  c.payloadGate=deferred();const p=watch(c);await wait(c,()=>requests(c,'payload')===1,'explicit payload pending');assert(c.ui.el('local-render-watch').disabled);assert(c.ui.el('local-render-delete').disabled);
  await focus(c);notify(c);await watch(c);await remove(c);assert.equal(requests(c,'payload'),1);assert.equal(requests(c,'delete'),0);assert.equal(c.confirmations,0);
  c.put('kinema','newest-atomic');c.payloadGate.resolve();await p;await delay(20);c.payloadGate=null;assert.equal(c.urls.length,1);assert.equal(await c.urls[0].blob.text(),'newest-atomic');assert.equal(c.ui.el('local-render-download').download,'newest-atomic.webm');assert.equal(requests(c,'payload'),1);assert.equal(c.mediaLoads,1);
  await focus(c);assert.equal(c.urls.length,1);assert.equal(requests(c,'payload'),1);
  c.put('kinema','changed');notify(c);await wait(c,()=>!visible(c,'local-render-video'),'replacement metadata only');assert.equal(c.revoked.length,1);assert.equal(requests(c,'payload'),1);assert(visible(c,'local-render-watch'));assert(!visible(c,'local-render-download'));
  c.payloadGate=deferred();const stale=watch(c);await wait(c,()=>requests(c,'payload')===2,'second requested payload');select(c,'transfer');await wait(c,()=>c.p.state.film.id==='transfer'&&visible(c,'local-render-panel'),'selected B');c.payloadGate.resolve();await stale;await delay(15);assert.equal(c.urls.length,1,'stale payload must not attach');assert(!visible(c,'local-render-video'));
  await remove(c);assert.equal(c.confirmations,1);assert.equal(c.records.has('transfer'),false);assert.equal(c.records.has('kinema'),true);assert(!visible(c,'local-render-panel'));assert.equal(requests(c,'payload'),2);
 }finally{await close(c);}
});

test('public direct rendered=1 retains explicit attachment; export and empty shell do not read payload',async()=>{
 let c=await launch({direct:true});try{await wait(c,()=>c.urls.length===1,'direct WebM');assert.deepEqual(c.calls,[['metadata','kinema'],['payload','kinema']]);assert.equal(await c.urls[0].blob.text(),'one');assert.equal(c.scrolls,1);await focus(c);assert.equal(requests(c,'payload'),1);c.put('kinema','direct-new');notify(c);await wait(c,()=>c.urls.length===2,'direct update');assert.equal(await c.urls[1].blob.text(),'direct-new');assert.equal(c.revoked.length,1);assert.equal(c.scrolls,1);c.ui.events.pagehide();assert.equal(c.revoked.length,2);const n=c.calls.length;await focus(c);notify(c);await delay(10);assert.equal(c.calls.length,n);c.ui.events.pageshow({persisted:true});await wait(c,()=>c.urls.length===3,'direct BFCache');assert.equal(await c.urls[2].blob.text(),'direct-new');}finally{await close(c);}
 c=await launch({exportMode:true});try{await delay(10);assert.deepEqual(c.calls,[]);assertNoPayload(c);}finally{await close(c);}
 c=await launch({empty:true});try{await delay(10);assert.deepEqual(c.calls,[['metadata','kinema']]);assertNoPayload(c);assert(!visible(c,'local-render-panel'));c.metaError=true;await focus(c);assert.match(c.ui.el('local-render-status').textContent,/metadata unavailable/);assertNoPayload(c);}finally{await close(c);}
});

for(const reject of [false,true])test('public pending delete coalesces notifications and old delete '+(reject?'error':'success')+' cannot mutate newer ABA epoch',async()=>{
 const c=await launch();try{
  await wait(c,()=>visible(c,'local-render-panel'),'metadata');c.deleteGate={...deferred(),commitFirst:!reject};const old=remove(c);await wait(c,()=>requests(c,'delete')===1,'delete pending');assert(c.ui.el('local-render-watch').disabled);assert(c.ui.el('local-render-delete').disabled);const n=c.calls.length;await focus(c);notify(c);await watch(c);await remove(c);assert.equal(c.calls.length,n);
  select(c,'transfer');await wait(c,()=>c.p.state.film.id==='transfer'&&visible(c,'local-render-panel'),'B');c.put('kinema','replacement');select(c,'kinema');await wait(c,()=>c.p.state.film.id==='kinema'&&visible(c,'local-render-panel'),'new A');await watch(c);await wait(c,()=>c.urls.length===1,'new A payload');const before=c.calls.length;if(reject)c.deleteGate.reject(Error('old delete rejected'));else c.deleteGate.resolve(true);await old;await delay(15);assert.equal(c.calls.length,before);assert.equal(c.revoked.length,0);assert(visible(c,'local-render-video'));assert.equal(c.ui.el('local-render-download').download,'replacement.webm');assert(!visible(c,'local-render-error'));assert.equal(await c.urls[0].blob.text(),'replacement');
 }finally{await close(c);}
});

test('public pagehide fences pending delete or payload; BFCache resumes metadata only',async()=>{
 let c=await launch();try{await wait(c,()=>visible(c,'local-render-panel'),'metadata');c.deleteGate={...deferred(),commitFirst:true};const inFlight=remove(c);await wait(c,()=>requests(c,'delete')===1,'pending delete');c.ui.events.pagehide();const n=c.calls.length;c.put('kinema','replacement');await focus(c);notify(c);c.deleteGate.resolve(true);await inFlight;await delay(15);assert.equal(c.calls.length,n);assert(!visible(c,'local-render-panel'));assertNoPayload(c);c.ui.events.pageshow({persisted:true});await wait(c,()=>visible(c,'local-render-panel'),'bfcache metadata');assertNoPayload(c);assert.equal(c.calls.length,n+1);}finally{await close(c);}
 c=await launch();try{await wait(c,()=>visible(c,'local-render-panel'),'metadata');c.payloadGate=deferred();const inFlight=watch(c);await wait(c,()=>requests(c,'payload')===1,'pending payload');c.ui.events.pagehide();const n=c.calls.length;c.payloadGate.resolve();await inFlight;await delay(15);assert.equal(c.urls.length,0);assert.equal(c.mediaLoads,0);await focus(c);notify(c);assert.equal(c.calls.length,n);assert(!visible(c,'local-render-panel'));c.ui.events.pageshow({persisted:true});await wait(c,()=>visible(c,'local-render-panel'),'bfcache metadata');assert.equal(requests(c,'payload'),1);assert.equal(c.urls.length,0);}finally{await close(c);}
});

test.after(async()=>{if(active)await close(active);hook.deregister();delete globalThis.__publicSavedWebm;URL.createObjectURL=old.url;URL.revokeObjectURL=old.revoke;});
