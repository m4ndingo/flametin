import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {validateLocalAiRun,validateAiRun,feedbackPath} from '../src/ai-feedback.js';
import {parseReceiptJson} from '../scripts/validate_ai_feedback.mjs';

// All records here are synthetic fixtures, not executed AI reports.
const run={
 schemaVersion:1,id:'fixture-one',recordType:'firsthand',modelSelection:'inherited',
 scope:{kind:'project',id:'fixture',tested:['Synthetic fixed frame check'],notTested:['Physical GPU','Motion','Visual quality']},
 execution:{id:'fixture-one',kind:'agent',actor:'Synthetic agent',stage:'Synthetic stage',
  requestedModel:null,actualModel:null,modelSource:null,effort:'max',actualEffort:null,
  status:'inherited-unverified',startedAt:null,finishedAt:null,elapsedSeconds:null,tokens:null,cost:null,
  notes:'Synthetic revision identifier; no actual engine checkout or measurements asserted.'},
 outcome:'partial',summary:'Synthetic receipt shape only.',
 limitations:[{id:'one-limit',origin:'engine',category:'render',description:'Synthetic observation of a hypothetical fixture.',severity:'medium',priority:'p1',verification:'observed',status:'open',evidence:[{description:'Synthetic reproducible check',path:'proof/fixture.json',command:'node scripts/check.mjs --time 2'}],affected:['Generic preview'],nextAction:'Check a matched control.'}]
};
const fresh=()=>structuredClone(run);
const valid=r=>{const v=validateLocalAiRun(r);assert.equal(v.valid,true,v.errors.join('\n'));assert.deepEqual(v,validateAiRun(r));};
const invalid=r=>assert.equal(validateLocalAiRun(r).valid,false);
const patchExecution=x=>({...fresh(),execution:{...run.execution,...x}});
const patchLimitation=x=>({...fresh(),limitations:[{...run.limitations[0],...x}]});

test('schema is individual canonical v1 only, with no registry or nonlocal reference',async()=>{
 const schema=JSON.parse(await fs.readFile(new URL('../docs/ai-feedback.schema.json',import.meta.url),'utf8'));
 assert.equal(schema.$ref,'#/$defs/run');assert.equal(Object.hasOwn(schema.$defs,'registry'),false);
 assert.equal(schema.$defs.run.properties.schemaVersion.const,1);
 for(const m of JSON.stringify(schema).matchAll(/"\$ref":"([^"]+)"/g))assert.match(m[1],/^#\/\$defs\//);
 valid(fresh());
 invalid({schemaVersion:1,runs:[fresh()]});
});

test('identity and explicit tested/not-tested scope: unknown is not confirmation',()=>{
 valid(fresh());
 valid({...fresh(),modelDeclaration:{id:'self-declared-model',source:'Synthetic declaration not host-confirmed'}});
 invalid(patchExecution({actualModel:'requested-model'}));
 invalid(patchExecution({actualEffort:'high'}));
 invalid(patchExecution({requestedModel:'requested-model'}));
 invalid({...fresh(),modelSelection:'explicit'});
 invalid({...fresh(),outcome:'completed',scope:{...run.scope,tested:[]}});
 invalid({...fresh(),scope:{kind:'engine',id:'fixture',tested:['check']}});
 valid({...fresh(),outcome:'failed',scope:{...run.scope,tested:[],notTested:['No engine evaluated']},limitations:[]});
 valid({...fresh(),outcome:'completed',limitations:[]});
 const explicit={...fresh(),modelSelection:'explicit',execution:{...run.execution,requestedModel:'requested-fixture-model',actualModel:'accepted-fixture-model',modelSource:'Synthetic host response',status:'confirmed',actualEffort:'high',startedAt:'2026-01-01T10:00:00.250Z',finishedAt:'2026-01-01T10:00:03.750Z',elapsedSeconds:3.5,tokens:{total:42,source:'Synthetic provider counters'},cost:{kind:'metered',amount:.02,currency:'EUR',source:'Synthetic meter'}}};
 valid(explicit);
 invalid({...explicit,modelDeclaration:{id:'different',source:'Synthetic declaration'}});
 invalid({...explicit,execution:{...explicit.execution,actualModel:null}});
 invalid({...explicit,execution:{...explicit.execution,modelSource:null}});
});

test('rejected calls, timing, counters, cost, and malformed coercions',()=>{
 const rejected={...fresh(),modelSelection:'explicit',execution:{...run.execution,requestedModel:'fixture-rejected-model',status:'rejected'},outcome:'failed',scope:{...run.scope,tested:[],notTested:['Engine not run']}};
 valid(rejected);
 invalid({...rejected,outcome:'completed'});
 invalid({...rejected,execution:{...rejected.execution,tokens:{total:0,source:'Synthetic invented usage'}}});
 invalid(patchExecution({elapsedSeconds:2}));
 invalid(patchExecution({startedAt:'2026-01-01T10:00:00Z',finishedAt:'2026-01-01T10:00:02Z',elapsedSeconds:3}));
 invalid(patchExecution({startedAt:'2026-01-01T10:00:00+01:00',finishedAt:'2026-01-01T10:00:02+01:00',elapsedSeconds:2}));
 invalid(patchExecution({tokens:{total:42,source:null}}));
 invalid(patchExecution({tokens:{total:1e40,source:'Synthetic telemetry'}}));
 invalid(patchExecution({tokens:{total:-1,source:'Synthetic telemetry'}}));
 invalid(patchExecution({cost:{kind:'metered',amount:.01,currency:'EUR',source:null}}));
 invalid(patchExecution({cost:{kind:'unknown',amount:0,currency:'EUR',source:null}}));
 invalid(patchExecution({kind:'render'}));
 invalid(patchExecution({id:'another'}));
 invalid(patchExecution({kind:{toString:null}}));
 invalid(patchExecution({status:{toString:null}}));
 invalid(patchExecution({cost:[]}));
});

test('limitations preserve origin, reproducibility, confidence and closure semantics',()=>{
 invalid(patchLimitation({evidence:[]}));
 invalid(patchLimitation({evidence:[{description:'Only description'}]}));
 valid(patchLimitation({evidence:[{description:'Synthetic command',command:'node scripts/check.mjs'}]}));
 valid(patchLimitation({origin:'host',category:'validation'}));
 for(const x of [{origin:'gpu'}, {category:'fake'}, {severity:'urgent'}, {priority:'max'}, {status:'finished'}])invalid(patchLimitation(x));
 valid(patchLimitation({verification:'hypothesis',evidence:[]}));
 invalid(patchLimitation({verification:'hypothesis',evidence:[],status:'resolved'}));
 valid(patchLimitation({status:'resolved'}));
 invalid(patchLimitation({status:'workaround'}));
 valid(patchLimitation({status:'workaround',workaround:'Synthetic alternative route'}));
 invalid({...fresh(),limitations:[run.limitations[0],run.limitations[0]]});
 invalid({...fresh(),limitations:Array(65).fill(run.limitations[0])});
});

test('curated relative evidence and no credential/private fields or echo',()=>{
 assert(feedbackPath('proof/fixture.json'));
 for(const p of ['/outside/a','../proof/a','proof/../a','file:///file','https://fixture.invalid/a','proof/%2e%2e/a','proof/a?token=x','C:\\private\\a','proof//a'])assert.equal(feedbackPath(p),false);
 for(const evidence of [[{description:'Invalid',path:'/home/operator/secret'}],[{description:'Invalid',command:'cat /tmp/session.log'}],[{description:'Invalid',command:'curl -H "Authorization: Bearer abcdef1234567890"'}]])invalid(patchLimitation({evidence}));
 invalid({...fresh(),secret:'test-only-not-a-credential'});
 invalid(patchExecution({credential:'test-only-not-a-credential'}));
 invalid(patchLimitation({apiKey:'test-only-not-a-credential'}));
 invalid(null);
});

test('parser rejects duplicates including escaped aliases and depth, accepts independent object keys',()=>{
 const accepted=JSON.stringify(fresh());
 assert.deepEqual(parseReceiptJson(accepted),fresh());
 assert.deepEqual(parseReceiptJson('{"a":[1,true,null,{"a":"string with \\" and \\u0061"}],"b":{"a":2}}'),{a:[1,true,null,{a:'string with " and a'}],b:{a:2}});
 assert.deepEqual(parseReceiptJson('{"\\u0061":1,"b":"a"}'),{a:1,b:'a'});
 for(const bad of ['{"a":1,"a":2}','{"a":1,"\\u0061":2}','{"list":[{"a":1,"\\u0061":2}]}','{"\\ud83d\\ude00":1,"😀":2}','{"x":1,}', '['.repeat(34)+'0'+']'.repeat(34)])assert.throws(()=>parseReceiptJson(bad),SyntaxError);
});

test('CLI validates explicit local single file and evidence without execution, append, network or mutation',async t=>{
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'cineforge-local-report-'));
 t.after(()=>fs.rm(folder,{recursive:true,force:true}));
 const project=path.join(folder,'project'),outside=path.join(folder,'local-reports');
 await fs.mkdir(project);await fs.mkdir(outside);
 const cli=fileURLToPath(new URL('../scripts/validate_ai_feedback.mjs',import.meta.url));
 const invoke=(...args)=>spawnSync(process.execPath,[cli,...args],{cwd:project,encoding:'utf8',timeout:10000});
 const receipt=path.join(outside,'fixture-one.json');const record=patchLimitation({evidence:[{description:'Synthetic witness',path:'proof/fixture.json',command:'node -e "require(\'fs\').writeFileSync(\'unexpected.txt\',\'bad\')"'}]});
 const bytes=JSON.stringify(record);await fs.writeFile(receipt,bytes);
 assert.equal(invoke(receipt).status,0);
 assert.equal(invoke(receipt,'--check-evidence').status,1);
 await fs.mkdir(path.join(project,'proof'));
 await fs.writeFile(path.join(project,'proof/fixture.json'),'{}');
 const result=invoke(receipt,'--check-evidence');assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/no certifica/);
 await assert.rejects(fs.access(path.join(project,'unexpected.txt')));
 assert.equal(await fs.readFile(receipt,'utf8'),bytes);
 await fs.writeFile(path.join(outside,'external.json'),'{}');
 const alias=path.join(project,'proof/escape.json');
 let link=true;
 try{await fs.symlink(path.join(outside,'external.json'),alias,'file');}catch(e){if(!['EPERM','EACCES','ENOSYS'].includes(e?.code))throw e;link=false;t.diagnostic('Symlink creation unavailable; containment check skipped on this host.');}
 if(link){
  await fs.writeFile(receipt,JSON.stringify(patchLimitation({evidence:[{description:'Synthetic path escape',path:'proof/escape.json'}]})));
  assert.equal(invoke(receipt,'--check-evidence').status,1);
 }
 await fs.writeFile(receipt,bytes);
 for(const args of [[],['--append',receipt],['--registry',receipt],[receipt,'--check-evidence','--check-evidence'],[receipt,receipt],[outside]])assert.equal(invoke(...args).status,1);
 if(link){const alias2=path.join(outside,'alias.json');await fs.symlink(receipt,alias2,'file');assert.equal(invoke(alias2).status,1);}
 const rejectedFile=path.join(outside,'invalid.json');
 for(const bad of ['{"duplicate":1,"duplicate":2}',bytes.replace('"outcome":','"outcome":"failed","outcome":'),JSON.stringify({...record,scope:{...record.scope,kind:'sk-test-only-not-a-credential-123'}}),bytes+'garbage',Buffer.from([0xff,0x80]),JSON.stringify({schemaVersion:1,runs:[record]})]){
  await fs.writeFile(rejectedFile,bad);const r=invoke(rejectedFile);assert.equal(r.status,1,r.stderr);assert(!r.stderr.includes('sk-test-only-not-a-credential-123'));assert(!r.stderr.includes(rejectedFile));
 }
 await fs.truncate(rejectedFile,16*1024*1024+1);assert.equal(invoke(rejectedFile).status,1);
 assert.deepEqual((await fs.readdir(project)).sort(),['proof']);
 assert.equal(await fs.readFile(receipt,'utf8'),bytes);
});
