/** Local desktop benchmark. No system-wide pip installs and no changes to the checkout. */
import {spawnSync} from 'node:child_process';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
const root=fileURLToPath(new URL('../',import.meta.url));
const win=process.platform==='win32';
const args=process.argv.slice(2);
const env={...process.env,PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1',CINEBENCH_NODE:process.execPath};
function execute(cmd,flags,quiet=false){
  const [bin,...prefix]=cmd;
  const r=spawnSync(bin,[...prefix,...flags],{cwd:root,env,encoding:'utf8',stdio:quiet?'pipe':'inherit'});
  if(!quiet && r.error)throw r.error;
  if(!quiet && r.status!==0)process.exit(r.status??2);
  return r;
}
const pythons=win?[['py','-3'],['python'],['python3']]:[['python3'],['python']];
function main(){
  let python=pythons.find(cmd=>execute(cmd,['-c','import sys; sys.exit(sys.version_info < (3,10))'],true).status===0);
  if(!python)throw Error('Se necesita Python 3.10+ con venv y pip.');
  if(args[0]==='--test'){
    execute(python,['tests/cinebench_test.py']);
    return;
  }
  if(!args.some(x=>['--help','-h','--preflight'].includes(x))){
    const check=['-c','import numpy, PIL.Image, playwright.async_api'];
    if(execute(python,check,true).status!==0){
      const version=execute(python,['-c','import sys;print("%d.%d"%sys.version_info[:2])'],true).stdout.trim();
      const venv=join(homedir(),'.cineforge','bench-py'+version);
      const exe=join(venv,win?'Scripts/python.exe':'bin/python');
      if(!existsSync(exe)){
        console.log('Creando entorno Python aislado en',venv);
        execute(python,['-m','venv',venv]);
      }
      python=[exe];
      if(execute(python,check,true).status!==0){
        console.log('Instalando dependencias locales del banco en',venv);
        execute(python,['-m','pip','install','--only-binary=:all:','playwright>=1.50,<2','numpy>=1.26,<3','Pillow>=10,<14']);
        execute(python,check);
      }
    }
  }
  execute(python,['scripts/cinebench.py',...args]);
}
try{main();}catch(e){console.error('CineBench:',e.message);process.exitCode=2;}
