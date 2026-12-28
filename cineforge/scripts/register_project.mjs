#!/usr/bin/env node
/** Register trusted, locally generated scene code. No network or publication. */
import {readFile,mkdir,open,lstat,rename,unlink} from 'node:fs/promises';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {ensureLocalServer,verifyLocalFiles} from './local_server.mjs';
import {localModuleName,localId,validLocalProject,parseLocalProjects,serializeLocalProjects,rectMetadata} from '../src/local-projects.js';
import {assertRectLightFilmFrame,rectLightAdvertised} from '../src/rect-light-entry.js';
import {films as builtins} from '../examples/films.js';import {researchEntries} from '../examples/research-catalog.js';
const root=fileURLToPath(new URL('../',import.meta.url)),registry=join(root,'examples/local-projects.js'),lock=registry+'.lock';
const hash=b=>createHash('sha256').update(b).digest('hex');
async function filePresent(p){try{const s=await lstat(p);if(!s.isFile()||s.isSymbolicLink())throw Error('Ruta no es un archivo regular: '+basename(p));return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
async function atomicWrite(p,data){const tmp=join(dirname(p),'.'+basename(p)+'.'+randomUUID()+'.tmp');try{const f=await open(tmp,'wx',0o644);try{await f.writeFile(data);await f.sync();}finally{await f.close();}await rename(tmp,p);}finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}}
async function previewFile(path){
 if(!await filePresent(path))throw Error('Imagen de preview no encontrada.');const stat=await lstat(path);if(stat.size<12||stat.size>20*1024*1024)throw Error('Preview debe pesar entre 12 bytes y 20 MiB.');const bytes=await readFile(path);if(bytes.length!==stat.size)throw Error('Preview cambiado durante lectura.');
 const ext=bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))?'png':bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff?'jpg':bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'webp':null;
 if(!ext)throw Error('Preview no reconocido: PNG, JPG o WebP únicamente.');const sha256=hash(bytes),relative=`./media/local-projects/${sha256}.${ext}`;return {bytes,entry:{path:relative,sha256,bytes:bytes.length,status:'local-image-unverified'}};
}
async function savePreview(p){
 const folder=join(root,'media/local-projects');await mkdir(folder,{recursive:true});for(const d of [join(root,'media'),folder]){const st=await lstat(d);if(!st.isDirectory()||st.isSymbolicLink())throw Error('Directorio local de imágenes inválido.');}
 const destination=join(root,p.entry.path);if(await filePresent(destination)){if(hash(await readFile(destination))!==p.entry.sha256)throw Error('Conflicto de bytes en imagen local.');return;}
 const f=await open(destination,'wx',0o644);try{await f.writeFile(p.bytes);await f.sync();}catch(e){await f.close();await unlink(destination).catch(()=>{});throw e;}finally{await f.close().catch(()=>{});}
}
function args(values){
 const o={port:8000,json:false};const seen=new Set(),usage='Uso: node scripts/register_project.mjs --module escena.js [--time segundos] [--preview imagen.png] [--port 8000] [--json]';
 for(let i=0;i<values.length;i++){
  const a=values[i];if(seen.has(a))throw Error(usage);seen.add(a);
  if(a==='--json'){o.json=true;continue;}
  const v=values[++i];if(!v||!['--module','--preview','--port','--time'].includes(a))throw Error(usage);
  if(a==='--module')o.module=v;else if(a==='--preview')o.preview=resolve(v);else if(a==='--time'){o.time=Number(v);if(!Number.isFinite(o.time)||o.time<0||!v.trim())throw Error('Tiempo inválido.');}
  else{o.port=Number(v);if(!Number.isInteger(o.port)||o.port<1024||o.port>65535)throw Error('Puerto inválido.');}
 }
 if(!localModuleName(o.module))throw Error('Indica el basename de un módulo .js dentro de examples/.');return o;
}
const finiteVec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
function validFrame(frame){
 const c=frame?.camera;
 return !!(Array.isArray(frame?.objects)&&finiteVec(c?.eye)&&finiteVec(c?.target)&&Math.hypot(...c.eye.map((x,i)=>x-c.target[i]))>1e-8&&(c.fov===undefined||(Number.isFinite(c.fov)&&c.fov>0&&c.fov<180))&&frame?.sun&&frame?.environment);
}
function getFrame(f,time){
 let frame;
 try{frame=f.frame(time);}catch(error){
  if(rectLightAdvertised(f)||/^(RectLight|Rectangle) R:/.test(String(error?.message||error)))throw error;
  return false;
 }
 // Registration may check one explicit authored cursor, never infer route
 // metadata from a frame or sanitize a malformed descriptor.
 return validFrame(assertRectLightFilmFrame(f,frame));
}

async function run(){
 const o=args(process.argv.slice(2)),officialIds=new Set([...builtins.map(f=>f.id),...researchEntries.flatMap(e=>[e.id,...(e.experiments??[]).map(x=>x.filmId)])]);const officialModules=new Set(researchEntries.flatMap(e=>[e.moduleName,...(e.previousModules??[]),...(e.experiments??[]).map(x=>x.moduleName)]));if(officialModules.has(o.module))throw Error('Módulo de catálogo oficial o experimento reservado. No se convierte en borrador.');
 const path=join(root,'examples',o.module);if(!await filePresent(path))throw Error('No existe examples/'+o.module);
 // The caller explicitly selects code generated/authorized locally; import only
 // that module, not arbitrary modules or script text from a registry record.
 const mod=await import(pathToFileURL(path).href);const films=Array.isArray(mod.films)?mod.films:mod.film?[mod.film]:[];if(!films.length)throw Error('El módulo debe exportar film o films.');const seen=new Set();const fresh=[];
 for(const f of films){
  if(!f||!localId(f.id)||typeof f.title!=='string'||!f.title.trim()||f.title.length>200||!Number.isFinite(f.duration)||f.duration<=0||!Number.isFinite(f.fps)||f.fps<=0||typeof f.frame!=='function')throw Error('Descriptor inválido: id, title, duration, fps y frame(t).');
  const rect=rectMetadata(f);
  if(rect&&o.preview)throw Error('RectLight R: no se admite imagen de preview no verificada en esta ruta; registra sin --preview.');
  if(seen.has(f.id)||officialIds.has(f.id))throw Error('ID duplicado/reservado: '+f.id);seen.add(f.id);
  let time=o.time??f.duration/2;
  if(time>f.duration)throw Error('Tiempo fuera de la duración de '+f.id+'.');
  if(!getFrame(f,time)){if(!rect&&o.time===undefined&&getFrame(f,0))time=0;else throw Error('No hay fotograma estructuralmente válido en '+f.id+' al segundo '+time+' (objects, cámara, luz y ambiente).');}
  fresh.push({id:f.id,title:f.title.trim(),moduleName:o.module,duration:f.duration,fps:f.fps,time,status:'draft',...(rect?{hasAreaLights:true}:{})});
 }

 if(o.preview&&films.length!==1)throw Error('Una preview no puede atribuirse a varios films; registra sin imagen.');const preview=o.preview?await previewFile(o.preview):null;
 let lockFile;try{lockFile=await open(lock,'wx',0o600);}catch(e){if(e.code==='EEXIST')throw Error('Otro registro está en progreso; reintenta al terminar.');throw e;}
 try{
  if(!await filePresent(registry))throw Error('Falta el registro local.');const prior=parseLocalProjects(await readFile(registry,'utf8'));const oldById=new Map(prior.map(e=>[e.id,e]));
  for(const entry of fresh){const old=oldById.get(entry.id);if(old&&old.moduleName!==entry.moduleName)throw Error('ID local ya registrado por '+old.moduleName+': '+entry.id);if(!rectMetadata(entry)&&old?.preview&&!preview&&old.time===entry.time)entry.preview=old.preview;if(preview)entry.preview={...preview.entry,...(o.time!==undefined?{time:entry.time}:{})};if(!validLocalProject(entry))throw Error('Metadatos no válidos: '+entry.id);}
  // Re-registering an existing module replaces its records as a single transaction,
  // including removal of IDs no longer exported. Other local modules remain intact.
  const next=[...prior.filter(e=>e.moduleName!==o.module),...fresh];if(new Set(next.map(e=>e.id)).size!==next.length)throw Error('Registro local duplicado.');
  // Resolve the exact project checkout before writing metadata: never print
  // an assumed port or reuse an unrelated process occupying the preferred one.
  let server=ensureLocalServer(o.port);
  const links=()=>fresh.map(e=>{
   const q=new URLSearchParams({film:e.id,module:e.moduleName,t:String(e.time)});
   return {...e,links:{viewer:new URL('index.html?'+q,server.url).href,gpu:new URL('gpu.html?'+q,server.url).href,studies:new URL('research.html',server.url).href}};
  });
  const files=(entries,includePreview)=>[
   ...entries.flatMap(e=>[{path:'index.html',url:e.links.viewer},{path:'gpu.html',url:e.links.gpu}]),
   {path:'research.html'},{path:'examples/'+o.module},{path:'examples/local-projects.js'},
   ...(includePreview&&preview?[{path:preview.entry.path}]:[])
  ];
  await verifyLocalFiles(server,files(links(),false));
  if(preview)await savePreview(preview);await atomicWrite(registry,serializeLocalProjects(next));
  let entries=links(),checks;
  try{checks=await verifyLocalFiles(server,files(entries,true));}
  catch(first){
   try{server=ensureLocalServer(o.port);entries=links();checks=await verifyLocalFiles(server,files(entries,true));}
   catch(second){throw Error('Borrador guardado localmente; no se han verificado los enlaces HTTP ('+second.message+'). Reejecuta el comando; no se ha publicado.');}
  }
  if(o.json)console.log(JSON.stringify({version:1,server,entries,checks,visualApproval:false,previewTimeExplicit:!!preview&&o.time!==undefined}));
  else{
   console.log('Servidor local verificado: '+server.url+(server.reused?' (reutilizado)':' (iniciado)'));
   for(const e of entries){console.log(e.title+' · Borrador local (sin aprobación de estudio)');console.log((rectMetadata(e)?'Aviso P no implementada: ':'3D: ')+e.links.viewer);console.log((rectMetadata(e)?'GPU R · fotograma bajo demanda: ':'GPU: ')+e.links.gpu);}
   console.log('Catálogo local: '+new URL('research.html',server.url).href);
   console.log('HTTP: '+checks.length+' respuestas coinciden con los archivos locales. Solo prueba de enlaces, no de render ni calidad.');
   if(o.preview&&o.time===undefined)console.log('La hora de la imagen aportada no está verificada; usa --time con el instante real de captura.');
   console.log('Recarga la página para ver los nuevos borradores. No se ha publicado ni modificado el catálogo de estudios.');
  }

 }finally{await lockFile.close();await unlink(lock);}
}
run().catch(e=>{console.error(e.message||e);process.exitCode=1;});
