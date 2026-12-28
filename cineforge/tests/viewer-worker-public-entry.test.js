import test from 'node:test';import {strict as assert} from 'node:assert';import {mkdtemp,cp,mkdir,writeFile,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url)),harness=fileURLToPath(new URL('./viewer-worker-public-harness.mjs',import.meta.url));
test('actual public P host and real Worker: newest local fallback, explicit local, unknown local, play=1 and ui=0',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'cineforge-p-worker-public-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 await cp(join(root,'src'),join(dir,'src'),{recursive:true});await mkdir(join(dir,'examples'));for(const n of ['index.html','package.json'])await cp(join(root,n),join(dir,n));
 const body=id=>`import{box}from'../src/geometry.js';const mesh=box(),obj={mesh,position:[0,0,0],rotation:[0,0,0],scale:[1,1,1],castShadow:true,material:{color:[.4,.4,.4],roughness:.7,metallic:0,grain:0}};export const film={id:'${id}',title:'${id}',duration:8,fps:24,frame:time=>({time,objects:[obj],camera:{eye:[0,0,3],target:[0,0,0],fov:48},sun:{direction:[0,1,0],color:[1,1,1],intensity:1},environment:{skyTop:[0,0,0],skyHorizon:[0,0,0],fogColor:[0,0,0],fogDensity:0,ambient:.2}})};`;
 await writeFile(join(dir,'examples/films.js'),body('alta')+'\nexport const films=[film];');
 for(const id of ['one','two','external'])await writeFile(join(dir,'examples',id+'.js'),body(id));
 await writeFile(join(dir,'examples/research-catalog.js'),'export const researchEntries=[];');
 const records=[{id:'one',time:1.2},{id:'two',time:2.7},{id:'missing',time:4.1}].map(r=>({...r,title:r.id,moduleName:r.id+'.js',duration:8,fps:24,status:'draft'}));
 await writeFile(join(dir,'examples/local-projects.js'),'export const localProjects='+JSON.stringify(records)+';');
 for(const mode of ['local','explicit','unknown','play','export']){
  const out=execFileSync(process.execPath,[harness,dir,mode],{encoding:'utf8',timeout:30000});const r=JSON.parse(out.trim().split('\n').at(-1));assert.equal(r.mode,mode);console.log(JSON.stringify(r));
 }
});
