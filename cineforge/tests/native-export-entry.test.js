import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
function nativeExport(args){
 const candidates=process.platform==='win32'?['py','python','python3']:['python3','python','py'];
 for(const python of candidates){
  const r=spawnSync(python,['scripts/native_export.py',...args],{cwd:root,encoding:'utf8',timeout:30000});
  if(r.error?.code==='ENOENT')continue;
  if(r.error)throw r.error;return r;
 }
 throw Error('Python 3 required for local native-export entry test.');
}
test('native export selects an independent module before interval validation, preserves built-in entry, and rejects path imports',async t=>{
 const dir=await fs.mkdtemp(join(tmpdir(),'cineforge-native-export-entry-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
 const registry=await Promise.all(['films.js','research-catalog.js','local-projects.js'].map(x=>fs.readFile(join(root,'examples',x))));
 const out=join(dir,'no-render.mp4'),valid=['--output',out,'--duration','0'];
 const standalone=nativeExport(['--film','flametin-avatar-v2','--module','flametin-avatar-v2.js',...valid]);
 assert.notEqual(standalone.status,0);assert.match(standalone.stderr,/Invalid frame interval/);
 const builtin=nativeExport(['--film','alta',...valid]);assert.notEqual(builtin.status,0);assert.match(builtin.stderr,/Invalid frame interval/);
 const invalidModule=nativeExport(['--film','alta','--module','../foo.js',...valid]);assert.notEqual(invalidModule.status,0);assert.match(invalidModule.stderr,/Invalid local module basename/);
 const invalidID=nativeExport(['--film','../alta','--module','flametin-avatar-v2.js',...valid]);assert.notEqual(invalidID.status,0);assert.match(invalidID.stderr,/Invalid film ID/);
 const mismatch=nativeExport(['--film','alta','--module','flametin-avatar-v2.js',...valid]);assert.notEqual(mismatch.status,0);assert.match(mismatch.stderr,/Unknown or duplicate film/);
 assert.deepEqual(await fs.readdir(dir),[]);
 assert.deepEqual(await Promise.all(['films.js','research-catalog.js','local-projects.js'].map(x=>fs.readFile(join(root,'examples',x)))),registry);
});
