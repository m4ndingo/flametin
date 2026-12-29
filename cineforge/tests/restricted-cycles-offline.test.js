import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
function python(args,input){
  const candidates=process.platform==='win32'?['py','python','python3']:['python3','python','py'];
  for(const executable of candidates){
    const r=spawnSync(executable,args,{cwd:root,input,encoding:'utf8',timeout:30000,env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}});
    if(r.error?.code==='ENOENT')continue;
    if(r.error)throw r.error;
    return r;
  }
  throw Error('Python 3 required for the local Cycles route test.');
}
const active=[['coat','Clearcoat'],['paired','Paired-Fresnel substrate'],['atmosphere','Physical atmosphere']];
const names=['absent','off','coat','paired','atmosphere','bad-coat','bad-paired','bad-atmosphere','late-coat','late-paired','late-atmosphere','invisible-coat'];
const material={kind:'default',color:[.55,.32,.2],roughness:.5,metallic:0,grain:0};
function run(module,id,start=0,count=1){return spawnSync(process.execPath,['scripts/cycles_export_scene.js',id,String(start),String(count),'4',module],{cwd:root,encoding:'utf8',timeout:30000});}
async function fixture(t){
  const dir=await fs.mkdtemp(join(tmpdir(),'cineforge-restricted-cycles-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const module=join(dir,'fixture.mjs');
  const source=`import {box} from ${JSON.stringify(pathToFileURL(join(root,'src/geometry.js')).href)};
import {earthAtmosphere} from ${JSON.stringify(pathToFileURL(join(root,'src/physical-atmosphere.js')).href)};
const mesh=box(.7,.5,.5),base=${JSON.stringify(material)};
export const films=${JSON.stringify(names)}.map(mode=>({id:mode,title:'Generic Cycles fixture',duration:1,fps:4,frame(time){
 const m=mode.startsWith('late-')?(time>=.5?mode.slice(5):'absent'):mode;
 const material={...base},environment={fogDensity:0,ambient:.2,exposure:1};
 if(m==='off'){material.clearcoat=0;material.clearcoatRoughness=.15;material.energySubstrate='legacy';environment.atmosphere={enabled:false}}
 if(m==='coat'||m==='invisible-coat'){material.clearcoat=.75;material.clearcoatRoughness=.12}
 if(m==='paired')material.energySubstrate='paired-fresnel';
 if(m==='atmosphere')environment.atmosphere=earthAtmosphere;
 if(m==='bad-coat')material.clearcoat=-.1;
 if(m==='bad-paired')material.energySubstrate='unknown';
 if(m==='bad-atmosphere')environment.atmosphere={enabled:true};
 return {time,objects:[{id:'sample',mesh,position:[0,.25,0],material,visible:m==='invisible-coat'?false:undefined}],camera:{eye:[0,1.5,4],target:[0,.3,0],fov:36},sun:{direction:[.42,.9,.15],color:[1,1,1],intensity:2,angularRadius:0},environment,lights:[]};
}}));`;
  await fs.writeFile(module,source);
  return {dir,module};
}
test('actual Cycles scene exporter accepts neutral/invisible and rejects active, malformed and late frames before JSON',async t=>{
  const {module}=await fixture(t);
  const normal=run(module,'absent'),off=run(module,'off'),hidden=run(module,'invisible-coat');
  for(const r of [normal,off,hidden])assert.equal(r.status,0,r.stderr);
  const n=JSON.parse(normal.stdout),f=JSON.parse(off.stdout),h=JSON.parse(hidden.stdout);
  assert.equal(n.frames[0].objects.length,1);assert.deepEqual(n.frames[0].objects[0].material,material);assert.deepEqual(n.meshes,f.meshes);
  assert.deepEqual(f.frames[0].objects[0].material,{...material,clearcoat:0,clearcoatRoughness:.15,energySubstrate:'legacy'});assert.deepEqual(f.frames[0].environment.atmosphere,{enabled:false});
  assert.deepEqual(h.frames[0].objects,[]);
  for(const [mode,label] of active){
    const first=run(module,mode),early=run(module,'late-'+mode,0,2),late=run(module,'late-'+mode,.5,1),multi=run(module,'late-'+mode,0,3);
    assert.equal(early.status,0,early.stderr);assert.deepEqual(JSON.parse(early.stdout).frames.map(f=>f.time),[0,.25]);
    for(const r of [first,late,multi]){assert.notEqual(r.status,0);assert.equal(r.stdout,'');assert.ok(r.stderr.includes(label+': legacy native Cycles cannot render'),r.stderr);}
  }
  for(const [mode,error] of [['bad-coat',/clearcoat/i],['bad-paired',/energySubstrate/i],['bad-atmosphere',/Physical atmosphere/]]){
    const r=run(module,mode);assert.notEqual(r.status,0);assert.equal(r.stdout,'');assert.match(r.stderr,error);
  }
});
test('actual Cycles film wrapper refuses late route before invoking optional Blender or writing MP4',async t=>{
  const {dir,module}=await fixture(t);
  for(const [mode,label] of active){
    const out=join(dir,mode+'.mp4');
    const r=python(['scripts/cycles_export.py','--film','late-'+mode,'--module',module,'--duration','.75','--fps','4','--output',out,'--width','64','--height','32','--samples','4','--diagnostic','--blender',join(dir,'not-an-installed-blender')]);
    assert.notEqual(r.status,0);assert.ok(r.stderr.includes(label+': legacy native Cycles cannot render'),r.stderr);assert.doesNotMatch(r.stderr,/FileNotFoundError/);
    await assert.rejects(fs.access(out));await assert.rejects(fs.access(out.replace(/\.mp4$/,'.json')));
  }
});
test('cached JSON Cycles refusal scans every frame; no Blender dependency or neutral downgrade',async t=>{
  const {module}=await fixture(t);const n=JSON.parse(run(module,'absent').stdout),f=JSON.parse(run(module,'off').stdout);
  // Load the exact standalone guard via AST, without importing optional bpy.
  const code="import sys,json,ast,pathlib;tree=ast.parse(pathlib.Path('scripts/cycles_render.py').read_text());guard=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='deny_restricted_scene_data');exec(compile(ast.Module(body=[guard],type_ignores=[]),'cycles_render.py','exec'));deny_restricted_scene_data(json.load(sys.stdin));print('accepted')";
  const check=data=>python(['-c',code],JSON.stringify(data));
  for(const data of [n,f]){const r=check(data);assert.equal(r.status,0,r.stderr);assert.equal(r.stdout.trim(),'accepted');}
  const mutations=[
    ['Physical atmosphere',frame=>{frame.environment.atmosphere={enabled:true}}],
    ['Physical atmosphere',frame=>{frame.environment.atmosphere={}}],
    ['Physical atmosphere',frame=>{frame.environment.atmosphere={enabled:0}}],
    ['Clearcoat',frame=>{frame.objects[0].material.clearcoat=.75}],
    ['Clearcoat',frame=>{frame.objects[0].material.clearcoat=null}],
    ['Clearcoat',frame=>{frame.objects[0].material.clearcoat=false}],
    ['Clearcoat',frame=>{frame.objects[0].material.clearcoatRoughness=.01}],
    ['Paired-Fresnel substrate',frame=>{frame.objects[0].material.energySubstrate='paired-fresnel'}],
    ['Paired-Fresnel substrate',frame=>{frame.objects[0].material.energySubstrate=null}]
  ];
  for(const [label,mutate] of mutations){const data=structuredClone(n),second=structuredClone(data.frames[0]);mutate(second);data.frames.push(second);const r=check(data);assert.notEqual(r.status,0);assert.equal(r.stdout,'');assert.ok(r.stderr.includes(label+': legacy native Cycles cannot render'),r.stderr);}
  // Existing raw input without atmosphere, or explicitly null, is neutral.
  const old=structuredClone(n);old.frames[0].environment.atmosphere=null;assert.equal(check(old).status,0);
});
