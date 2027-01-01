import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const packedNames=['tri','bvh','mat','params','post-params','trace.wgsl','present.wgsl'];

test('actual native P exporter and embedded R loader refuse opt-in PBR/clear atmosphere before output; absent/OFF remain valid',async t=>{
  // A unique temporary generic synthetic module, not a catalog change. Run the
  // embedded JavaScript loader verbatim without needing Python wgpu or a GPU.
  const moduleName='__native_restricted_'+randomUUID()+'.js',modulePath=join(root,'examples',moduleName);
  const fixture=`import {box,earthAtmosphere} from '../src/engine.js';
  export const films=['absent','off','atmosphere','clearcoat','paired','malformed','late'].map(mode=>({
    id:'audit-'+mode,title:mode,duration:1,fps:24,frame:t=>({
     objects:[{id:'sample',mesh:box(.7,.5,.5),position:[0,.25,0],material:{kind:'default',color:[.55,.32,.2],roughness:.5,metallic:0,grain:0,...(mode==='clearcoat'?{clearcoat:.6,clearcoatRoughness:.12}:mode==='paired'?{energySubstrate:'paired-fresnel'}:mode==='off'?{clearcoat:0,clearcoatRoughness:.15,energySubstrate:'legacy'}:{})}}],
     camera:{eye:[0,2,4],target:[0,.3,0],fov:45},sun:{direction:[0,1,0],angularRadius:0,intensity:2,color:[1,1,1]},
     lights:[],environment:{fogDensity:0,ambient:.2,exposure:1,...(mode==='atmosphere'||mode==='late'&&t>=.5?{atmosphere:earthAtmosphere}:mode==='off'?{atmosphere:{enabled:false}}:mode==='malformed'?{atmosphere:{enabled:'yes'}}:{})},time:t
    })
  }));`;
  await fs.writeFile(modulePath,fixture,{flag:'wx'});
  t.after(()=>fs.rm(modulePath,{force:true}));
  const temp=await fs.mkdtemp(join(tmpdir(),'cineforge-native-restricted-test-'));
  t.after(()=>fs.rm(temp,{recursive:true,force:true}));
  const nativePy=await fs.readFile(join(root,'scripts','gpu_native_smoke.py'),'utf8');
  const matches=[...nativePy.matchAll(/^  code=r'''([^\n]*)'''\s*$/gm)];
  assert.equal(matches.length,1,'expected actual embedded R loader, not a test copy');
  const nativeSource=matches[0][1];
  function run(args){const result=spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',timeout:30000});if(result.error)throw result.error;return result;}
  function runP(mode,count=1,fps=24){return run(['scripts/export_scene.js','audit-'+mode,'0',String(count),String(fps),'2','--module',moduleName]);}
  async function runR(mode,kind='full'){
    const out=join(temp,mode+'-'+kind);await fs.mkdir(out);
    const result=run(['--input-type=module','-e',nativeSource,out,'audit-'+mode,'0','64','32',kind,moduleName,'','fast','no']);
    return {...result,out};
  }
  const ordinaryP=runP('absent'),offP=runP('off');
  assert.equal(ordinaryP.status,0,ordinaryP.stderr);assert.equal(offP.status,0,offP.stderr);
  const data=JSON.parse(ordinaryP.stdout),offData=JSON.parse(offP.stdout);
  // Authored disabled metadata may remain in P JSON, but geometry, legacy
  // camera, light and packed scene remain identical.
  assert.deepEqual(offData.meshes,data.meshes);
  for(const field of ['camera','sun','vp','lightVP','cameraMVP','shadowMVP','lights','toneMapUniforms','bloomUniforms','cloudUniforms','vacuumUniforms','causticUniforms'])assert.deepEqual(offData.frames[0][field],data.frames[0][field],field);
  const ordinaryR=await runR('absent'),offR=await runR('off');
  assert.equal(ordinaryR.status,0,ordinaryR.stderr);assert.equal(offR.status,0,offR.stderr);
  for(const name of packedNames)assert.deepEqual(await fs.readFile(join(ordinaryR.out,name)),await fs.readFile(join(offR.out,name)),name);
  assert.equal((await fs.stat(join(ordinaryR.out,'params'))).size,448);
  for(const [mode,name] of [['atmosphere','Physical atmosphere'],['clearcoat','Clearcoat'],['paired','Paired-Fresnel substrate']]){
    const p=runP(mode),r=await runR(mode);
    assert.notEqual(p.status,0);assert.ok(p.stderr.includes(name+': legacy native P cannot render the active experimental route'),p.stderr);assert.equal(p.stdout,'');
    assert.notEqual(r.status,0);assert.ok(r.stderr.includes(name+': legacy native R cannot render the active experimental route'),r.stderr);
    assert.deepEqual(await fs.readdir(r.out),[]);
  }
  const pMalformed=runP('malformed'),rMalformed=await runR('malformed');
  for(const malformed of [pMalformed,rMalformed]){
    assert.notEqual(malformed.status,0);assert.match(malformed.stderr,/Physical atmosphere: explicit enabled boolean required/);
  }
  assert.equal(pMalformed.stdout,'');assert.deepEqual(await fs.readdir(rMalformed.out),[]);
  const lateP=runP('late',2,2),lateR=await runR('late','animation');
  assert.notEqual(lateP.status,0);assert.match(lateP.stderr,/Physical atmosphere: legacy native P cannot render/);assert.equal(lateP.stdout,'');
  assert.notEqual(lateR.status,0);assert.match(lateR.stderr,/Physical atmosphere: legacy native R cannot render/);assert.deepEqual(await fs.readdir(lateR.out),[]);
});
