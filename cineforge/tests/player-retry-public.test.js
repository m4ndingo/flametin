import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const entry=fileURLToPath(new URL('./public-player-retry-entry.mjs',import.meta.url));
// Actual viewer, procedural TRANSFER and Worker bridge, simulated KHR clock
// and context-local late error; no native browser or GPU performance claim.
for(const [mode,label] of [
 ['candidate','hard startup timeout isolates retry canvas and preserves current controls/healthy project switch'],
 ['slow','60-second warning lets a 70-second simulated shader finish on the same job'],
 ['cancel','explicit cancel after slow warning isolates old pending work before its cleanup'],
 ['loss','startup context loss rejects old work and restored tainted canvas waits explicit retry']
])test('public player retry: '+label,()=>{
 const raw=execFileSync(process.execPath,[entry,root,mode],{encoding:'utf8',timeout:90000});
 const result=JSON.parse(raw.trim().split('\n').at(-1));assert.equal(result.mode,mode);
 console.log(JSON.stringify(result));
});
