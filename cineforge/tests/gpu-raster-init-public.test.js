import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
function run(script,args){
 const p=spawnSync(process.execPath,[join(root,'tests',script),...args],{cwd:root,encoding:'utf8',timeout:60000,maxBuffer:2**21});
 assert.equal(p.status,0,p.stderr||String(p.error??p.signal));
 const report=JSON.parse(p.stdout);assert.equal(report.ok,true);return report;
}
for(const mode of ['main','worker'])test('actual public Mi GPU same-project cold base survives four edits: '+mode,()=>{
 const r=run('public-raster-init-entry.mjs',[root,'candidate',mode]);
 assert.deepEqual([r.cold.links,r.cold.shaders,r.calls.length],[3,6,1]);
 assert.equal(r.calls[0].aborted,false);assert.equal(r.frames.length,1);assert.equal(r.frames[0].time,4.4);
 assert.equal(r.prep.length,1);assert.equal(r.prep[0].time,4.4);assert.equal(r.webgpuCalls,0);
 assert.equal(r.final.deletedPrograms,r.final.programs);assert.equal(r.final.deletedShaders,r.final.shaders);
 if(mode==='worker')assert.ok(r.workerFrames>=4);else assert.equal(r.workerFrames,0);
});
test('actual public raster initialisation lifecycle latest-wins, hard cancel, KHR failure, context restore and A/B',()=>{
 const r=run('public-raster-init-lifecycle.mjs',[root]);assert.equal(r.cases.length,14);
 assert(r.cases.every(c=>c.ok===true&&c.final.deletedPrograms===c.final.programs&&c.final.deletedShaders===c.final.shaders));
});
