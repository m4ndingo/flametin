import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,cp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {recordingGL} from './renderer-mesh-cache-harness.mjs';
import {NodeFrameWorker} from './frame-preparation-node-adapter.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(fn,label){for(let i=0;i<2000;i++){if(fn())return;await delay(5);}throw Error('timeout '+label);}
const opt='&view=free&quality=draft';
const query='?film=kinema&t=2.345&w=1920&h=1080';
const fixtureScene=`
import {box} from '../src/geometry.js';
const mesh=box(.6,.5,.4);
const base={kind:'default',color:[.45,.38,.32],roughness:.5,metallic:0,grain:0};
export const film={id:'local-draft-explore-test',title:'Local draft explore test',duration:2,fps:24,frame:time=>{
 const material={...base};if(time>=.5){material.clearcoat=.8;material.clearcoatRoughness=.15;}
 return {time,objects:[{mesh,material}],camera:{eye:[0,1.2,3],target:[0,0,0],fov:48},sun:{direction:[.3,1,.4],intensity:2,color:[1,1,1],angularRadius:0},environment:{fogDensity:0,ambient:.2,exposure:1},lights:[]};
}};`;
const localPreview='./media/local-projects/'+'a'.repeat(64)+'.png';

async function entry(t,q,{viewport=[1600,900],webgl=true,localFixture=false}={}){
 const dir=await mkdtemp(join(tmpdir(),'cineforge-public-draft-explore-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 await cp(join(root,'src'),join(dir,'src'),{recursive:true});await cp(join(root,'examples'),join(dir,'examples'),{recursive:true});
 await cp(join(root,'package.json'),join(dir,'package.json'));
 if(localFixture){
  await writeFile(join(dir,'examples/local-draft-explore-test.js'),fixtureScene);
  const rec={id:'local-draft-explore-test',title:'Local draft explore test',moduleName:'local-draft-explore-test.js',duration:2,fps:24,time:.2,status:'draft',preview:{path:localPreview,sha256:'a'.repeat(64),bytes:100,status:'local-image-unverified',time:.2}};
  await writeFile(join(dir,'examples/local-projects.js'),'export const localProjects = '+JSON.stringify([rec])+';\n');
 }
 const mocked=recordingGL({useHashes:false}),g=mocked.g,programs=[],draws=[],assets=[],workers=[],posts=[],requests=[],els=new Map(),raf=new Map(),winEvents={};let held=false,contextCalls=0,rafId=0;
 const create=g.createProgram,queryProgram=g.getProgramParameter;
 g.createProgram=()=>{const p=create();programs.push(p);return p;};
 g.getExtension=name=>name==='KHR_parallel_shader_compile'?{COMPLETION_STATUS_KHR:g.COMPLETION_STATUS_KHR}:null;
 g.getProgramParameter=(p,k)=>{if(k===g.COMPLETION_STATUS_KHR){if(!held)p.complete=true;return !!p.complete;}if(k===g.LINK_STATUS)return true;return queryProgram(p,k);};
 class Elem{
  constructor(tag='DIV'){this.tagName=tag;this.value='';this.attrs={};this.children=[];this.dataset={};this.events={};this.style={setProperty(){}};this.classList={add(){},toggle(){}};this.hidden=false;this.textContent='';this.width=64;this.height=32;}
  append(...items){this.children.push(...items)}addEventListener(k,f){this.events[k]=f}setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}pause(){}load(){}
  getBoundingClientRect(){return {left:0,width:viewport[0],height:viewport[1]}}focus(){}querySelector(){return new Elem()}
  getContext(name){if(name==='2d')return {drawImage(){}};contextCalls++;return webgl?g:null;}
 }
 const el=id=>{if(!els.has(id))els.set(id,new Elem());return els.get(id);};
 for(const m of (await readFile(join(root,'index.html'),'utf8')).matchAll(/\bid="([^"]+)"/g))el(m[1]);
 el('project-study-list').replaceChildren=function(...items){this.children=items;};
 globalThis.location={search:q,protocol:'http:',href:'https://e.test/index.html'+q};globalThis.history={state:null,replaceState(_s,_t,href){location.href=href;location.search=new URL(href).search;}};
 globalThis.document={baseURI:location.href,body:new Elem(),getElementById:id=>{assert.ok(els.has(id),id);return el(id)},querySelector:()=>new Elem(),addEventListener(){},createElement:tag=>new Elem(tag)};
 globalThis.window={addEventListener(k,f){winEvents[k]=f;},devicePixelRatio:1};globalThis.cancelAnimationFrame=x=>raf.delete(x);globalThis.requestAnimationFrame=fn=>{raf.set(++rafId,fn);return rafId;};
 globalThis.ResizeObserver=class{observe(){}};globalThis.Image=class{
  set src(s){this._src=s;assets.push(String(s));queueMicrotask(()=>{this.naturalWidth=640;this.naturalHeight=360;this.onload?.();})}get src(){return this._src;}
 };
 globalThis.BroadcastChannel=class{addEventListener(){}};globalThis.fetch=async url=>{requests.push(String(url));return {ok:false}};
 globalThis.Worker=class extends NodeFrameWorker{constructor(url){super(url);workers.push(this);}postMessage(data){posts.push({kind:data.kind,time:data.time});super.postMessage(data);}};
 const {Renderer}=await import(pathToFileURL(join(dir,'src/renderer.js')));
 const render=Renderer.prototype.render;
 Renderer.prototype.render=function(frame,options){const stats=render.call(this,frame,options);draws.push({time:frame.time,quality:options.quality,coat:!!stats.experimentalClearcoat,width:this.canvas.width,height:this.canvas.height,camera:frame.camera});return stats;};
 await import(pathToFileURL(join(dir,'src/player.js')));
 const p=window.cineforge;
 t.after(()=>{winEvents.pagehide?.();p.renderer?.dispose();});
 return {p,el,programs,draws,assets,workers,posts,requests,contexts:()=>contextCalls,hold:v=>held=v,tick:now=>{for(const [k,f] of [...raf]){raf.delete(k);f(now)}}};
}
const dims=frame=>[frame.width,frame.height];
const rLink=m=>new URL(m.el('project-gpu-link').attrs.href,'https://e.test').searchParams;

for(const [label,viewport,expected] of [['desktop',[1600,900],[960,540]],['mobile',[480,270],[480,270]]])test('public draft Explore stays lazy, caps live pixels and keeps exact R frame: '+label,async t=>{
 const m=await entry(t,query+opt,{viewport}),p=m.p;
 assert.equal(p.state.mode,'pending');assert.equal(m.workers.length,0);assert.equal(m.contexts(),0);assert.equal(m.programs.length,0);
 assert.equal(await p.loadPreview(),true);assert.equal(m.workers.length,1);assert.equal(m.draws.length,1);assert.deepEqual(dims(m.draws[0]),expected);
 assert.equal(m.draws[0].time,2.345);assert.deepEqual(p.state.fixedResolution,[1920,1080]);assert.deepEqual([rLink(m).get('w'),rLink(m).get('h')],['1920','1080']);assert.equal(rLink(m).get('t'),'2.345');
 assert.match(m.el('stats').textContent,/Exploración adaptativa/);
 const n=m.posts.length,prev=m.draws.at(-1),canvas=p.getCanvas();
 canvas.events.pointerdown({pointerId:1,clientX:10,clientY:20});canvas.events.pointermove({pointerId:1,clientX:75,clientY:32});canvas.events.pointerup({pointerId:1});m.tick(100);
 assert.notDeepEqual(m.draws.at(-1).camera.eye,prev.camera.eye);const orbit=m.draws.at(-1).camera.eye;
 canvas.events.wheel({deltaY:-100,preventDefault(){}});m.tick(130);assert.notDeepEqual(m.draws.at(-1).camera.eye,orbit);assert.equal(m.posts.length,n,'same pose reuses raw frame');
 await p.setTime(2.4);assert.equal(m.draws.at(-1).time,2.4);assert.deepEqual(dims(m.draws.at(-1)),expected);
 p.setQuality('cine');assert.deepEqual(dims(m.draws.at(-1)),[1920,1080]);p.setQuality('draft');assert.deepEqual(dims(m.draws.at(-1)),expected);
 p.resize(1280,720);assert.deepEqual(dims(m.draws.at(-1)),[1280,720]);assert.deepEqual([rLink(m).get('w'),rLink(m).get('h')],['1280','720']);
 assert.deepEqual(m.assets,[]);assert.ok(m.requests.every(x=>!String(x).includes('/proof/')));
});

for(const suffix of ['&quality=draft',opt+'&ui=0',opt+'&play=1',opt+'&inspection=opaque',opt+'&guidedInspection=opaque',opt+'&profile=opaque',opt+'&rpack=worker',opt+'&view=free'])test('legacy exact dimensions not reinterpreted: '+suffix,async t=>{
 const m=await entry(t,query+suffix);
 if(suffix.includes('ui=0')||suffix.includes('play=1'))await wait(()=>m.p.ready,'exact auto route');
 else{assert.equal(m.p.state.mode,'pending');assert.equal(await m.p.loadPreview(),true);}
 assert.deepEqual(dims(m.draws[0]),[1920,1080]);assert.equal(m.draws[0].quality,'draft');assert.equal(m.p.state.draftExplore,false);
 if(m.p.state.playing)m.p.pause();
});
test('physical request remains unavailable and does not start draft Explore',async t=>{
 const m=await entry(t,query+opt+'&mode=physical');
 assert.equal(m.p.state.mode,'pending');assert.equal(m.p.state.draftExplore,false);assert.equal(m.contexts(),0);assert.equal(m.workers.length,0);
 assert.match(m.p.state.error,/capturas históricas/);
});
test('official missing WebGL is explicit and never requests absent historical assets',async t=>{
 const m=await entry(t,query+opt,{webgl:false});
 assert.equal(m.p.state.mode,'pending');assert.equal(m.contexts(),0);
 assert.equal(await m.p.loadPreview(),false);assert.equal(m.p.state.mode,'fallback');assert.equal(m.workers.length,0);assert.equal(m.programs.length,0);assert.equal(m.draws.length,0);
 assert.equal(m.p.state.projectCursor,2.345);assert.equal(m.el('transport').hidden,true);assert.equal(m.el('offline-preview').hidden,true);assert.equal(m.el('retry-live').hidden,false);assert.match(m.p.state.error,/WebGL2 no disponible/);assert.match(m.el('engine-status').textContent,/WEBGL2/);
 assert.deepEqual(m.assets,[]);assert.ok(m.requests.every(x=>!String(x).includes('/proof/')));
});
const localQuery='?film=local-draft-explore-test&module=local-draft-explore-test.js&t=.2&w=1920&h=1080'+opt;
test('local fallback keeps only user-supplied unverified image and requested cursor',async t=>{
 const m=await entry(t,localQuery,{webgl:false,localFixture:true});
 assert.equal(await m.p.loadPreview(),false);await wait(()=>!m.el('offline-preview').hidden,'local still');
 assert.equal(m.p.state.still.local,true);assert.equal(m.p.state.still.src,localPreview);
 assert.equal(m.p.state.projectCursor,.2);assert.equal(m.workers.length,0);assert.equal(m.programs.length,0);assert.deepEqual(m.assets,[localPreview]);
 assert.match(m.el('offline-label').textContent,/NO VERIFICADA/);assert.match(m.el('static-details').textContent,/no es interactiva/);assert.match(m.el('engine-status').textContent,/WEBGL2 NO DISPONIBLE/);
});
test('PR10 late clearcoat prewarm retains prior draft frame until selected shader ready',async t=>{
 const m=await entry(t,localQuery,{localFixture:true});assert.equal(await m.p.loadPreview(),true);
 assert.equal(m.draws.length,1);assert.equal(m.draws[0].coat,false);assert.deepEqual(dims(m.draws[0]),[960,540]);assert.equal(m.programs.length,3);
 m.hold(true);const p=m.p.setTime(.8);await wait(()=>m.programs.length===4,'clearcoat program preparation');
 assert.equal(m.draws.length,1);assert.deepEqual([m.p.getCanvas().width,m.p.getCanvas().height],[960,540]);assert.match(m.el('stats').textContent,/Preparando shaders/);
 m.hold(false);assert.equal(await p,true);assert.equal(m.draws.length,2);assert.equal(m.draws.at(-1).coat,true);assert.equal(m.draws.at(-1).time,.8);assert.deepEqual(dims(m.draws.at(-1)),[960,540]);assert.equal(rLink(m).get('w'),'1920');assert.equal(rLink(m).get('h'),'1080');
});

test('public pan moves eye and target together, reset restores exact authored camera and worker pose',async t=>{
 const m=await entry(t,query+opt,{viewport:[960,540]});const p=m.p;
 assert.equal(m.el('camera-pan').disabled,true);assert.equal(await p.loadPreview(),true);
 const before=structuredClone(m.draws.at(-1).camera),posts=m.posts.length,canvas=p.getCanvas();
 assert.equal(m.el('camera-pan').disabled,false);
 m.el('camera-pan').events.click();assert.equal(m.el('camera-pan').attrs['aria-pressed'],'true');
 canvas.events.pointerdown({pointerId:1,clientX:10,clientY:20,pointerType:'mouse',button:0});
 canvas.events.pointermove({pointerId:1,clientX:70,clientY:45});canvas.events.pointerup({pointerId:1});m.tick(100);
 const after=m.draws.at(-1).camera,delta=after.eye.map((x,i)=>x-before.eye[i]);
 assert.ok(Math.hypot(...delta)>0);for(let i=0;i<3;i++)assert.ok(Math.abs((after.target[i]-before.target[i])-delta[i])<1e-10);
 assert.equal(p.state.time,2.345);assert.equal(m.posts.length,posts);assert.match(m.el('project-link-info').textContent,/plano original.*no esta vista/);
 m.el('reset-camera').events.click();m.tick(130);
 assert.deepEqual(m.draws.at(-1).camera,before);assert.equal(m.el('camera-pan').attrs['aria-pressed'],'false');assert.equal(m.posts.length,posts);
 // Shift drag while in orbit mode is pan. A cancelled pointer cannot draw.
 canvas.events.pointerdown({pointerId:2,clientX:10,clientY:20,shiftKey:true,pointerType:'mouse',button:0});
 canvas.events.pointermove({pointerId:2,clientX:30,clientY:20});canvas.events.pointercancel({pointerId:2});m.tick(160);
 assert.notDeepEqual(m.draws.at(-1).camera.target,before.target);
 const count=m.draws.length;canvas.events.pointermove({pointerId:2,clientX:45,clientY:20});m.tick(200);assert.equal(m.draws.length,count);
 m.el('reset-camera').events.click();m.tick(230);assert.deepEqual(m.draws.at(-1).camera,before);
 // Two-finger motion is pinch and pan, no change to physical output w/h.
 canvas.events.pointerdown({pointerId:3,clientX:100,clientY:100,pointerType:'touch'});
 canvas.events.pointerdown({pointerId:4,clientX:200,clientY:100,pointerType:'touch'});
 canvas.events.pointermove({pointerId:4,clientX:230,clientY:125});canvas.events.pointerup({pointerId:3});canvas.events.pointerup({pointerId:4});m.tick(260);
 assert.notEqual(p.state.orbit.zoom,1);assert.notDeepEqual(m.draws.at(-1).camera.target,before.target);
 assert.equal(m.posts.length,posts);assert.equal(rLink(m).get('w'),'1920');assert.equal(rLink(m).get('h'),'1080');assert.equal(rLink(m).get('inspection'),null);
});
