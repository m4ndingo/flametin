/** Compile WebGL programs without an early blocking shader status query.
 * KHR_parallel_shader_compile permits nonblocking COMPLETION_STATUS_KHR
 * polling. Without the extension link/status calls may still block in a
 * driver; yielding between calls does not turn them into async GPU work. */
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function abortError(){const e=new Error('Preparación WebGL cancelada');e.name='AbortError';return e;}
export function awaitProgramJob(job,signal){
 if(!signal)return job;if(signal.aborted)return Promise.reject(abortError());
 return new Promise((resolve,reject)=>{
  const abort=()=>{cleanup();reject(abortError());};const cleanup=()=>signal.removeEventListener('abort',abort);
  signal.addEventListener('abort',abort,{once:true});
  Promise.resolve(job).then(v=>{cleanup();resolve(v);},e=>{cleanup();reject(e);});
 });
}
function report(fn,value){try{fn?.(value);}catch{}}
/** Allocate a transactional group of exact source strings. Never hand a
 * partly linked group to render; cleanup every program/shader on failure. */
export async function makeProgramsAsync(gl,specs,{signal,onStatus,yieldToMain=pause,maxWaitMs=60000,now=()=>Date.now(),abandonSignal}={}){
 if(!Array.isArray(specs)||!specs.length||new Set(specs.map(s=>s.key)).size!==specs.length)throw Error('Grupo GLSL inválido');
 const keep=[],allocated=[];let success=false,quiescent=false,deadline=false;const ext=gl.getExtension?.('KHR_parallel_shader_compile');const token=ext?.COMPLETION_STATUS_KHR;const parallel=Number.isInteger(token);
 const start=now(),check=()=>{if(signal?.aborted)throw abortError();if(gl.isContextLost?.())throw Error('WebGL2: contexto perdido durante compilación GLSL');};
 const wait=async ms=>{await yieldToMain(ms);check();};
 const status=(state,extra={})=>report(onStatus,{state,total:specs.length,parallel,elapsedMs:Math.max(0,now()-start),...extra});
 try{
  check();if(abandonSignal?.aborted)throw abortError();status('compiling',{completed:0,message:'Preparando shaders WebGL2…'});await wait(0);
  for(const spec of specs){
   check();if(abandonSignal?.aborted)break;if(typeof spec.vs!=='string'||typeof spec.fs!=='string')throw Error('Fuente GLSL inválida');
   const entry={key:spec.key,label:spec.label??spec.key,v:null,f:null,p:null};allocated.push(entry);
   entry.v=gl.createShader(gl.VERTEX_SHADER);if(!entry.v)throw Error('No se pudo reservar vertex shader: '+entry.label);
   gl.shaderSource(entry.v,spec.vs);gl.compileShader(entry.v);
   // One task boundary before the large fragment submission, even when a
   // driver provides no background compilation support.
   await wait(0);entry.f=gl.createShader(gl.FRAGMENT_SHADER);if(!entry.f)throw Error('No se pudo reservar fragment shader: '+entry.label);
   gl.shaderSource(entry.f,spec.fs);gl.compileShader(entry.f);
   await wait(0);entry.p=gl.createProgram();if(!entry.p)throw Error('No se pudo reservar programa: '+entry.label);
   gl.attachShader(entry.p,entry.v);gl.attachShader(entry.p,entry.f);gl.linkProgram(entry.p);
  }
  if(parallel){
   // The extension specification guarantees this query is nonblocking, not
   // that compileShader/linkProgram or other WebGL calls can never stall.
   let pending=allocated.slice();
   while(pending.length){
    check();pending=pending.filter(e=>gl.getProgramParameter(e.p,token)!==true);
    check();status('compiling',{completed:allocated.length-pending.length,message:'Compilando shaders WebGL2: '+(allocated.length-pending.length)+'/'+allocated.length});
    if(pending.length){
     if(now()-start>=maxWaitMs&&!deadline){
      if(!abandonSignal)throw Error('La compilación GLSL sigue pendiente; reintenta o cambia de dispositivo.');
      deadline=true;status('deadline',{completed:allocated.length-pending.length,message:'La compilación GLSL sigue pendiente. No se iniciará otra hasta que termine o se pierda el contexto.'});
     }
     await wait((abandonSignal?.aborted||deadline)?50:8);
    }
   }
  }
  // Only for the interactive startup owner: when KHR is unavailable, obtain
  // completion of every submitted link before abandoning the group. These
  // native status queries can block; the browser cannot interrupt them.
  let links;
  if(abandonSignal&&!parallel){
   links=new Map();for(const e of allocated){await wait(0);links.set(e.p,gl.getProgramParameter(e.p,gl.LINK_STATUS));}
  }
  quiescent=true;
  if(abandonSignal?.aborted||deadline)throw abortError();
  const result={};
  for(const entry of allocated){
   await wait(0);check();
   // Query LINK_STATUS after parallel completion (one unavoidable potentially
   // blocking status query per program without the extension). Shader logs
   // and COMPILE_STATUS are needed only to diagnose genuine linker failure.
   if(!(links?links.get(entry.p):gl.getProgramParameter(entry.p,gl.LINK_STATUS))){
    const logs=[gl.getProgramInfoLog(entry.p)];for(const s of [entry.v,entry.f])if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))logs.push(gl.getShaderInfoLog(s));
    throw Error('CineForge link ('+entry.label+'): '+logs.filter(Boolean).join('\n'));
   }
   const uniforms={};const n=gl.getProgramParameter(entry.p,gl.ACTIVE_UNIFORMS);
   for(let i=0;i<n;i++){const u=gl.getActiveUniform(entry.p,i);if(!u)throw Error('Uniforme GLSL no disponible: '+entry.label);uniforms[u.name]=gl.getUniformLocation(entry.p,u.name);}
   result[entry.key]={p:entry.p,uniforms};keep.push(entry.p);
   if(!parallel)status('compiling',{completed:keep.length,message:'Preparando shaders WebGL2: '+keep.length+'/'+allocated.length});
  }
  check();if(abandonSignal?.aborted)throw abortError();success=true;status('ready',{completed:keep.length,message:'Shaders WebGL2 preparados.'});return result;
 }catch(error){
  // If a native submission/status call failed before completion, deletion
  // alone (even following WebGL context loss) is no proof of native
  // compiler quiescence. The owner must fail closed.
  if(abandonSignal&&!quiescent&&allocated.length){
   error=Object.assign(new Error(error?.message||String(error),{cause:error}),{nativeCompilationUncertain:true});
  }
  throw error;
 }finally{
  for(const e of allocated){if(!success&&e.p)try{gl.deleteProgram(e.p);}catch{};for(const s of [e.v,e.f])if(s)try{gl.deleteShader(s);}catch{};}
 }
}
