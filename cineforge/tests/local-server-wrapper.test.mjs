import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import net from 'node:net';
import { createHash } from 'node:crypto';

const fixture = fileURLToPath(new URL('../',import.meta.url));
test('exact public Node wrapper keeps distinct copied checkouts, covers CLI and byte verification against patched server', async t=>{
  const roots=[],pids=[];
  let holder;
  t.after(async()=>{
    // Only PIDs returned for newly started processes in these test roots.
    for(const pid of pids){try{process.kill(pid)}catch(e){if(e.code!=='ESRCH')throw e}}
    if(holder?.listening)await new Promise(r=>holder.close(r));
    await Promise.all(roots.map(d=>fs.rm(d,{recursive:true,force:true,maxRetries:10,retryDelay:50})));
  });
  const sha=b=>createHash('sha256').update(b).digest('hex');
  for(const name of ['A','B']){
    const d=await fs.mkdtemp(join(tmpdir(),'cineforge-wrapper-'+name+'-'));roots.push(d);
    await fs.mkdir(join(d,'scripts'));await fs.mkdir(join(d,'src'));
    for(const f of ['serve_local.py','local_server.mjs'])await fs.copyFile(join(fixture,'scripts',f),join(d,'scripts',f));
    await fs.writeFile(join(d,'index.html'),'same HTML');
    await fs.writeFile(join(d,'src','engine.js'),'same engine bytes');
    await fs.writeFile(join(d,'unique.txt'),name);
  }
  const [a,b]=roots;
  holder=net.createServer(socket=>socket.destroy());
  await new Promise((ok,reject)=>{holder.once('error',reject);holder.listen(0,'127.0.0.1',ok)});
  const preferred=holder.address().port;
  const start=(dir,port)=>{
    const s=spawnSync(process.execPath,['scripts/local_server.mjs','--port',String(port)],{cwd:dir,encoding:'utf8',timeout:120000});
    assert.equal(s.status,0,s.stderr);
    const r=JSON.parse(s.stdout);if(!r.reused)pids.push(r.pid);return r;
  };
  const one=start(a,preferred);assert.equal(one.reused,false);assert.notEqual(one.port,preferred);
  await fs.copyFile(join(a,'.cineforge-server-id'),join(b,'.cineforge-server-id'));
  const two=start(b,one.port);assert.equal(two.reused,false);assert.notEqual(two.port,one.port);
  assert.notEqual(await fs.readFile(join(a,'.cineforge-server-id'),'utf8'),await fs.readFile(join(b,'.cineforge-server-id'),'utf8'));
  assert.deepEqual(start(a,preferred),{url:one.url,port:one.port,reused:true,pid:null});
  assert.deepEqual(start(b,one.port),{url:two.url,port:two.port,reused:true,pid:null});
  assert.equal(holder.listening,true);assert.equal(pids.length,2);
  const apiA=await import(pathToFileURL(join(a,'scripts','local_server.mjs')).href);
  const apiB=await import(pathToFileURL(join(b,'scripts','local_server.mjs')).href);
  for(const [api,server,name] of [[apiA,one,'A'],[apiB,two,'B']]){
    const checks=await api.verifyLocalFiles(server,[{path:'src/engine.js'},{path:'index.html',url:'index.html?film=test'},{path:'unique.txt'}]);
    assert.deepEqual(checks.map(c=>[c.path,c.sha256]),[['src/engine.js',sha('same engine bytes')],['index.html',sha('same HTML')],['unique.txt',sha(name)]]);
    await assert.rejects(api.verifyLocalFiles(server,[{path:'../private.txt'}]),/Ruta local no válida/);
    await assert.rejects(api.verifyLocalFiles(server,[{path:'unique.txt',url:'http://127.0.0.1:1/unique.txt'}]),/Enlace local no válido/);
  }
  // Wrong checkout does have identical engine source and index, but unique
  // content differs; wrapper's exact byte validation catches this too.
  await assert.rejects(apiA.verifyLocalFiles(two,[{path:'unique.txt'}]),/no sirve los bytes actuales/);
});
