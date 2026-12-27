import test from 'node:test';
import {strict as assert} from 'node:assert';
import {mkdtemp,cp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';import {fileURLToPath,pathToFileURL} from 'node:url';
import {createFramePreparation} from '../src/frame-preparation.js';
import {createProjectCatalog} from '../src/project-catalog.js';
import {extendedLightingRoute,volumetricFogUniforms} from '../src/extended-lighting.js';
import {finiteDryRequest,createFiniteDryTicket} from '../src/finite-dry-route.js';
import {NodeFrameWorker} from './frame-preparation-node-adapter.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
test('public Worker known built-in, finite dry and cone frames remain exact',async()=>{
 for(const [id,moduleName,time] of [
  ['kinema','',2.345],['c65-fog-spot-open-on','c65-finite-dry-chart.js',2],['extended-local-spot-center','extended-lighting-regression.js',.5]
 ]){
  const q=new URLSearchParams({film:id,t:String(time),w:'426',h:'240'});if(moduleName)q.set('module',moduleName);
  const c=createFramePreparation({WorkerClass:NodeFrameWorker});
  try{
   const r=await c.load(q);assert.equal(r.film.id,id);assert.equal(r.moduleName,moduleName);assert.equal(r.time,time);assert.deepEqual(r.resolution,[426,240]);
   const direct=await createProjectCatalog().fromQuery(q),raw=direct.film.frame(time);assert.deepEqual(r.raw,raw);
   if(finiteDryRequest(raw)){assert.equal(r.film.hasVolumetricFog,true);assert.deepEqual(createFiniteDryTicket(r.raw,{mode:'P',film:r.film}),createFiniteDryTicket(raw,{mode:'P',film:direct.film}));}
   else assert.deepEqual(extendedLightingRoute(r.raw),extendedLightingRoute(raw));
   const next=await c.frame(time);assert.deepEqual(next.raw,direct.film.frame(time));if(id==='kinema')assert.equal(next.raw.objects[0].mesh,r.raw.objects[0].mesh);
  }finally{c.dispose();}
 }
});
test('public Worker catalogue default recovers broken latest local and preserves legacy artistic shaft route',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'cineforge-worker-public-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await cp(join(root,'src'),join(dir,'src'),{recursive:true});await mkdir(join(dir,'examples'));await cp(join(root,'package.json'),join(dir,'package.json'));
 const moduleBody=(id,shaft=false)=>`import{box}from'../src/geometry.js';
 const mesh=box();const obj={mesh,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:{kind:'default',color:[.4,.4,.4],roughness:.7,metallic:0,grain:0}};
 export const film={id:'${id}',title:'${id}',duration:8,fps:24,frame:time=>({time,objects:[obj],camera:{eye:[0,0,3],target:[0,0,0],fov:48},sun:{direction:[0,1,0],color:[1,1,1],intensity:1},environment:{skyTop:[0,0,0],skyHorizon:[0,0,0],fogColor:[0,0,0],fogDensity:0,ambient:.2,volumetricFog:${shaft}},lights:[]})};`;
 const builtin=moduleBody('alta')+'\nexport const films=[film];';
 const records=[{id:'one',time:1.2},{id:'two',time:2.7},{id:'missing',time:4.1}].map(r=>({...r,title:r.id,moduleName:r.id+'.js',duration:8,fps:24,status:'draft'}));
 await writeFile(join(dir,'examples/films.js'),builtin);
 await writeFile(join(dir,'examples/research-catalog.js'),'export const researchEntries=[];');
 await writeFile(join(dir,'examples/local-projects.js'),'export const localProjects='+JSON.stringify(records)+';');
 await writeFile(join(dir,'examples/one.js'),moduleBody('one'));
 await writeFile(join(dir,'examples/two.js'),moduleBody('two',true));
 const publicClient=(await import(pathToFileURL(join(dir,'src/frame-preparation.js')))).createFramePreparation;
 const c=publicClient({WorkerClass:NodeFrameWorker});
 try{
  const result=await c.load(new URLSearchParams());assert.equal(result.film.id,'two');assert.equal(result.moduleName,'two.js');assert.equal(result.time,2.7);assert.match(result.warning,/borrador local/);
  const direct=(await import(pathToFileURL(join(dir,'examples/two.js')))).film.frame(2.7);
  assert.deepEqual(result.raw,direct);assert.equal(finiteDryRequest(result.raw),null);assert.equal(volumetricFogUniforms(result.raw.environment).enabled,true);assert.ok(extendedLightingRoute(result.raw));
  assert.throws(()=>extendedLightingRoute({...result.raw,lights:Array.from({length:9},()=>({position:[0,1,0],color:[1,1,1],intensity:1}))}),/separate/);
 }finally{c.dispose();}
});
