#!/usr/bin/env node
/** Validate one local v1 receipt only. No imports from a registry, network,
 * automatic writes, or execution of evidence commands. */
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {validateLocalAiRun} from '../src/ai-feedback.js';

const MAX_BYTES=16*1024*1024;
const MAX_DEPTH=32;
const usage='Uso: node scripts/validate_ai_feedback.mjs informe.json [--check-evidence]';

/** JSON.parse establishes grammar. This bounded walk separately rejects duplicate
 * property names (including escaped aliases) before semantic validation. */
export function parseReceiptJson(text){
 const data=JSON.parse(text);
 let i=0;
 const space=()=>{while(i<text.length&&/[ \t\r\n]/.test(text[i]))i++;};
 function string(key){
  const start=i++;
  while(i<text.length){
   const c=text[i++];
   if(c==='\\')i++;
   else if(c==='"')return key?JSON.parse(text.slice(start,i)):undefined;
  }
  throw new SyntaxError('invalid JSON string');
 }
 function walk(depth){
  if(depth>MAX_DEPTH)throw new SyntaxError('JSON depth limit');
  space();
  if(text[i]==='{'){
   i++;space();if(text[i]==='}'){i++;return;}
   const keys=new Set();
   while(true){
    space();const key=string(true);
    if(keys.has(key))throw new SyntaxError('duplicate JSON key');
    keys.add(key);space();i++;walk(depth+1);space();
    if(text[i++]==='}')return;
   }
  }
  if(text[i]==='['){
   i++;space();if(text[i]===']'){i++;return;}
   while(true){walk(depth+1);space();if(text[i++]===']')return;}
  }
  if(text[i]==='"'){string(false);return;}
  while(i<text.length&&!/[\s,}\]]/.test(text[i]))i++;
 }
 walk(0);
 return data;
}

/** Explicit regular-file read only. Bound the bytes and reject changed file size.
 * The caller may intentionally put the report outside the HTTP-served checkout. */
async function readReceipt(filename){
 const before=await fs.lstat(filename);
 if(!before.isFile()||before.size<1||before.size>MAX_BYTES)throw Error('invalid receipt file');
 const fd=await fs.open(filename,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{
  const stat=await fd.stat();
  if(!stat.isFile()||stat.size!==before.size||stat.dev!==before.dev||stat.ino!==before.ino)throw Error('invalid receipt file');
  const bytes=Buffer.alloc(stat.size+1);
  let off=0;
  while(off<bytes.length){
   const {bytesRead}=await fd.read(bytes,off,bytes.length-off,off);
   if(bytesRead===0)break;
   off+=bytesRead;
  }
  if(off!==stat.size)throw Error('receipt changed during read');
  return parseReceiptJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,off)));
 }finally{await fd.close();}
}

function options(argv){
 const files=argv.filter(x=>!x.startsWith('-'));
 const flags=argv.filter(x=>x.startsWith('-'));
 if(files.length!==1||flags.length>1||flags.some(x=>x!=='--check-evidence'))return null;
 return {filename:files[0],checkEvidence:flags.length===1};
}

async function evidenceUnderRoot(root,relative){
 try{
  const resolved=await fs.realpath(path.join(root,relative));
  const inside=path.relative(root,resolved);
  return inside!==''&&inside!=='..'&&!inside.startsWith('..'+path.sep)&&!path.isAbsolute(inside)&&(await fs.stat(resolved)).isFile();
 }catch{return false;}
}

export async function main(argv){
 const opts=options(argv);
 if(!opts){console.error(usage);return 1;}
 let data;
 try{data=await readReceipt(opts.filename);}
 catch{console.error('No se pudo leer un informe JSON UTF-8 válido: archivo regular, ≤16 MiB, sin claves duplicadas y profundidad ≤32.');return 1;}
 const result=validateLocalAiRun(data);
 if(!result.valid){console.error(result.errors.join('\n'));return 1;}
 if(opts.checkEvidence){
  let root;
  try{root=await fs.realpath(process.cwd());}
  catch{console.error('No se pudo verificar el directorio de proyecto.');return 1;}
  const missing=[];
  for(const [j,l] of data.limitations.entries())for(const [k,e] of l.evidence.entries()){
   if(e.path&&!await evidenceUnderRoot(root,e.path))missing.push('limitation '+(j+1)+' evidence '+(k+1)+': archivo relativo no accesible dentro del proyecto');
  }
  if(missing.length){console.error(missing.join('\n'));return 1;}
 }
 console.log('Informe IA v1 válido (estructura'+(opts.checkEvidence?' y existencia de archivos relativos':'')+'); no certifica el contenido de la evidencia, identidad, calidad ni rendimiento.');
 return 0;
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 process.exitCode=await main(process.argv.slice(2));
}
