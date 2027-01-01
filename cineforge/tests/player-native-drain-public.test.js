import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const entry=fileURLToPath(new URL('./public-player-native-drain-entry.mjs',import.meta.url));
// Actual Player, Renderer and Worker; adversarial synthetic native compiler
// work survives handle deletion and context loss. Not a real GPU/driver test.
for(const [mode,label] of [
 ['queue','canceled cold compiler drains before new context probe or native work'],
 ['queue-cancel','cancel while waiting creates no renderer or stale draw'],
 ['queue-switch','latest scene wins while waiting for old native compile'],
 ['partial','cancel between vertex and fragment submissions drains only begun link'],
 ['timeout','hard UI deadline cannot license overlapping native compiler work'],
 ['loss','unobserved native work stays blocked through loss, restore and explicit retry']
])test('public player native compiler drain: '+label,()=>{
 const raw=execFileSync(process.execPath,[entry,root,mode],{encoding:'utf8',timeout:90000});
 const result=JSON.parse(raw.trim().split('\n').at(-1));assert.equal(result.mode,mode);
 assert.equal(result.overlaps.length,0);console.log(JSON.stringify(result));
});
