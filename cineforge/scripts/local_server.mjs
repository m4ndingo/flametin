#!/usr/bin/env node
/** Start/reuse the actual checkout with Python, including Windows py.
 * No external network or process termination. The server owns loopback only. */
import {spawnSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const root=fileURLToPath(new URL('../',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function ensureLocalServer(preferredPort=8000){
  if(!Number.isInteger(preferredPort)||preferredPort<1024||preferredPort>65535)throw Error('Puerto debe estar entre 1024 y 65535.');
  const candidates=process.platform==='win32'?['py','python','python3']:['python3','python','py'];
  const missing=[];
  for(const executable of candidates){
    const p=spawnSync(executable,[join(root,'scripts','serve_local.py'),'--port',String(preferredPort)],{cwd:root,encoding:'utf8',timeout:120000,windowsHide:true});
    if(p.error?.code==='ENOENT'){missing.push(executable);continue;}
    if(p.error)throw Error('No se pudo iniciar/verificar el servidor local: '+p.error.message);
    if(p.status!==0)throw Error('No se pudo iniciar/verificar el servidor local: '+(p.stderr?.trim()||('salida '+p.status)));
    let server;try{server=JSON.parse(p.stdout.trim());}catch{throw Error('Respuesta inválida de serve_local.py.');}
    if(!server||!Number.isInteger(server.port)||server.port<preferredPort||server.port>=preferredPort+20||server.port>65535||server.url!==`http://127.0.0.1:${server.port}/`||typeof server.reused!=='boolean'||(server.reused?server.pid!==null:!Number.isSafeInteger(server.pid)||server.pid<=0))throw Error('Servidor local no válido.');
    return server;
  }
  throw Error('Python 3 no encontrado ('+missing.join(', ')+'). Instálalo para servir CineForge.');
}

/** Verify the current exact local file bytes on each user entrypoint. This is
 * an HTTP/static-file check; it cannot establish that a scene rendered. */
export async function verifyLocalFiles(server, files){
  if(server?.url!==`http://127.0.0.1:${server?.port}/`)throw Error('URL local no válida.');
  const checks=await Promise.all(files.map(async ({path,url=path})=>{
    if(typeof path!=='string'||path.startsWith('/')||path.split('/').includes('..')||path.includes('\\'))throw Error('Ruta local no válida.');
    const endpoint=new URL(url,server.url);
    if(endpoint.origin!==new URL(server.url).origin||endpoint.pathname!=='/'+path.replace(/^\.\//,''))throw Error('Enlace local no válido.');
    const expected=await readFile(join(root,path));
    const response=await fetch(endpoint,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)});
    if(!response.ok)throw Error('HTTP '+response.status+' para '+endpoint.pathname);
    const actual=Buffer.from(await response.arrayBuffer());
    if(!actual.equals(expected))throw Error('El servidor no sirve los bytes actuales de '+path);
    return {path:path.replace(/^\.\//,''),url:endpoint.href,bytes:expected.length,sha256:sha(expected)};
  }));
  return checks;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  try{
    const args=process.argv.slice(2);if(args.length&&!(args.length===2&&args[0]==='--port'))throw Error('Uso: node scripts/local_server.mjs [--port 8000]');
    console.log(JSON.stringify(ensureLocalServer(args.length?Number(args[1]):8000)));
  }catch(e){console.error(e.message||e);process.exitCode=1;}
}
