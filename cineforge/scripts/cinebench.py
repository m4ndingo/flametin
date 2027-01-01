#!/usr/bin/env python3
"""CineForge 0.5.82. Ejecutar desde cineforge/. El código fuente del motor no se modifica."""
import os, shutil, stat
from cinebench_report import write_report
import argparse, asyncio, base64, csv, hashlib, json, math, platform, re
import statistics, subprocess, sys, time, traceback, threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path, PureWindowsPath

SHA = '8cf0f57c921bd17804f2a8b4b8b4e9c007756a22'
NODE=os.environ.get('CINEBENCH_NODE','node')
CINEFORGE_ROOT=Path(__file__).resolve().parents[1]
def default_benchmarks_root():
    override=os.environ.get('CINEBENCH_OUT_DIR','').strip()
    return Path(override).expanduser() if override else Path.home()/'CineForge-benchmarks'

def benchmark_checkout_roots():
    # Protect the served directory AND the containing Git checkout. Ancestor
    # marker fallback also works if Git is missing (a local run is allowed).
    root=CINEFORGE_ROOT.resolve()
    roots={root}
    for parent in (root,*root.parents):
        marker=parent/'.git'
        if marker.is_file() or (marker.is_dir() and (marker/'HEAD').is_file()):
            roots.add(parent.resolve())
    try:
        g=subprocess.run(['git','-C',str(root),'rev-parse','--show-toplevel'],
                         capture_output=True,text=True,encoding='utf8',errors='strict',timeout=5)
        if g.returncode==0 and g.stdout.strip():roots.add(Path(g.stdout.strip()).resolve())
    except (OSError,UnicodeError,subprocess.TimeoutExpired):
        pass
    return roots

def require_benchmarks_checkout():
    # The JS preflight resolves modules and local_server from cwd. Do not
    # permit an absolute runner path from checkout A to serve checkout B
    # while applying A's output protection or provenance.
    if Path.cwd().resolve()!=CINEFORGE_ROOT or not (CINEFORGE_ROOT/'src/webgpu-renderer.js').is_file():
        raise ValueError('Ejecuta CineBench desde la misma carpeta flametin/cineforge/ del ejecutor.')

def ambiguous_windows_path(path):
    # Refuse device namespace spellings, drive-relative inputs and alternate
    # data streams. A normal UNC path or absolute drive path is still subject
    # to resolved ancestry and no-reparse checks.
    value=str(path)
    p=PureWindowsPath(value)
    slash=chr(92); namespace=value.replace('/',slash)
    return (namespace.startswith((slash*2+'?'+slash,slash*2+'.'+slash)) or bool(p.drive and not p.is_absolute()) or
            any(':' in part for part in p.parts[1 if p.anchor else 0:]))

def linked_or_reparse(info):
    return (stat.S_ISLNK(info.st_mode) or bool(getattr(info,'st_file_attributes',0)&0x400)
            or bool(getattr(info,'st_reparse_tag',0)))

def validated_benchmarks_path(path):
    # .gitignore does not block our loopback Python HTTP server. Validate
    # both the requested path and the resolved destination, before any write.
    # Reject symlinks/junctions along the requested route; never create an
    # alias in the served tree. This is not a security sandbox for arbitrary
    # aliases created independently elsewhere or concurrent path mutation.
    error='Usa una carpeta CineBench fuera del repositorio y servidor, sin enlaces ni junctions.'
    try:
        requested=Path(path).expanduser()
        if '..' in requested.parts or (os.name=='nt' and ambiguous_windows_path(requested)):
            raise ValueError(error)
        absolute=requested.absolute()
        lexical=Path(os.path.abspath(absolute))
        resolved=absolute.resolve()
        roots=benchmark_checkout_roots()
        if any(v.is_relative_to(root) for v in (lexical,resolved) for root in roots):raise ValueError(error)
        # Compare existing ancestor identities as well as strings. This is
        # important for a platform alias (e.g. DOS short name) spelling the
        # same physical checkout differently. Unknown/concurrent path changes
        # remain outside this non-adversarial local path preflight.
        identities={(info.st_dev,info.st_ino) for info in (root.stat() for root in roots)}
        for part in (absolute,*absolute.parents):
            try: info=part.lstat()
            except FileNotFoundError:continue
            if linked_or_reparse(info) or not stat.S_ISDIR(info.st_mode):
                raise ValueError(error)
            if info.st_ino and (info.st_dev,info.st_ino) in identities:
                raise ValueError(error)
        return resolved
    except (OSError,RuntimeError,ValueError):
        raise ValueError(error) from None
# Git trees of the PR #7 merge. Remain comparable across documentation and runner commits.
BASE_TREES={'src':'ddba97def774d4db4748459a29bd0fdee0e6bae9','examples':'cff76c963dbf00403a63336feb67e45fa94590d1'}
MODULES = ['extended-lighting-regression.js','c64-light-bloom-combined.js','c65-finite-dry-chart.js']
E, G, V = 'extended-local-', 'c64-lb-', 'c65-fog-'
CORE = [E+x for x in 'legacy8 9-off 9-on 16-off 16-on spot-dark spot-center spot-outside spot-penumbra spot-blocked'.split()]
CORE += [G+x for x in 'spot-center-off spot-center-gaussian spot-blocked-gaussian spot-dark-gaussian spot-center-zero spot-center-underflow 9-dark-gaussian 9-lit-gaussian 16-dark-gaussian 16-lit-gaussian'.split()]
CORE += [V+x for x in 'spot-open-off spot-open-on spot-near-blocker-on spot-beyond-emitter-on combined-off combined-on combined-disabled combined-on-zero combined-on-default multi-on multi-on-default'.split()]
SMOKE = [E+'spot-center', E+'spot-blocked',G+'spot-center-off',G+'spot-center-gaussian',V+'combined-off',V+'combined-on']
# Exact public code, including fail-closed checks. This step never creates a GPU device.
PREFLIGHT = r"""
import assert from 'node:assert/strict';
import {ensureLocalServer,verifyLocalFiles} from './scripts/local_server.mjs';
import {buildGpuScene} from './src/gpu-scene.js';
import {packGpuParams,prepareFiniteDryFrame} from './src/webgpu-renderer.js';
import {finiteDryRequest,assertFiniteDryFilmFrame,denyFiniteDryOffline} from './src/finite-dry-route.js';
import {extendedLightingRoute} from './src/extended-lighting.js';
import {denseBloomRequested,denseBloomBudget} from './src/bloom-gaussian.js';
const {modules,width,height,motion}=JSON.parse(process.argv[1]);
const cases=[], counts=[], names=new Set();
for(const mod of [...modules,...(motion?['films.js']:[])]){
 const {films}=await import('./examples/'+mod);
 const moving=mod==='films.js';
 const list=moving?[films.find(f=>f.id==='transfer')]:films;
 counts.push(list.length);
 for(const f of list){
  assert(f && !names.has(f.id)); names.add(f.id);
  if(moving)assert.equal(f.fps,25);
  for(let i=0;i<(moving?motion:1);i++){
   const t=moving ? .3+i/f.fps : 2, frame=f.frame(t);
   assert.equal(frame.time,t);
   assertFiniteDryFilmFrame(f,frame);
   const finite=!!finiteDryRequest(frame), gaussian=!!denseBloomRequested(frame.environment);
   const ext=finite||!!extendedLightingRoute(frame);
   const pack=finite?prepareFiniteDryFrame(frame,width,height,{}):null;
   const scene=pack?.scene??buildGpuScene(frame);
   const params=pack?.params??packGpuParams(frame,width,height,scene.nodeCount);
   assert.equal(params.f32.byteLength,finite?512:448);
   assert.equal(params.lightingF32?.byteLength??0,ext?816:0);
   if(ext)assert.equal(new Uint32Array(params.lightingF32.buffer,params.lightingF32.byteOffset,1)[0],frame.lights.length);
   if(finite)assert.throws(()=>denyFiniteDryOffline(frame));
   if(gaussian)denseBloomBudget(width,height);
   if(moving)assert(!ext && !finite && !gaussian);
   if(f.id==='extended-local-spot-center'){
    for(const override of [{volumetricFog:true},{bloom:{kernel:'legacy',intensity:.3,threshold:.6,radius:.65}}])
     assert.throws(()=>extendedLightingRoute({...frame,environment:{...frame.environment,...override}}));
    assert.throws(()=>extendedLightingRoute(frame,{diagnostics:true}));
   }
   cases.push({id:f.id,key:moving?'transfer-'+i:f.id,mod,t,finite,gaussian,ext,
    lights:frame.lights?.length??0,triangles:scene.triangleCount,camera:frame.camera});
  }
 }
}
assert.deepEqual(counts.slice(0,3),[10,23,21]);
const server=ensureLocalServer();
const paths=['package.json','src/renderer.js','src/webgpu-renderer.js','src/finite-dry-route.js',
 'src/extended-lighting.js','src/bloom-gaussian.js',...new Set(cases.map(c=>'examples/'+c.mod))];
const files=await verifyLocalFiles(server,paths.map(path=>({path})));
console.log(JSON.stringify({server,files,cases}));
"""

# One renderer and one canvas per backend and case. A fresh setFrame for every R draw.
INIT = r"""async ({c,b,width,height,timeoutMs})=>{
 const start=performance.now(), now=()=>performance.now();
 const mark=stage=>{window.cinebenchStage=stage;};
 mark('import');
 const [{films},{assertFiniteDryFilmFrame},mod]=await Promise.all([
  import(location.origin+'/examples/'+c.mod),import(location.origin+'/src/finite-dry-route.js'),
  import(location.origin+(b==='P'?'/src/renderer.js':'/src/webgpu-renderer.js'))]);
 const f=films.find(x=>x.id===c.id);
 const equalPose=(a,b)=>a===b||(typeof a==='number'&&typeof b==='number'&&Math.abs(a-b)<1e-10)||
  (!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&Object.keys(a).length===Object.keys(b).length&&
   Object.keys(a).every(k=>Object.hasOwn(b,k)&&equalPose(a[k],b[k])));
 const importMs=now()-start;
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;canvas.style.maxWidth='100%';
 document.body.replaceChildren(canvas);
 const tick=now();
 mark('renderer-init');
 // Keep the benchmark's requested deadline, rather than silently using
 // the shorter interactive-viewer 60s WebGL polling default. The outer
 // Playwright deadline still bounds the complete initialization/draw.
 const compile={maxWaitMs:timeoutMs,onStatus:e=>{
  mark(e.group==='base'?'webgl-base-shaders':e.group?'webgl-optional-shaders':'renderer-init');
 }};
 const r=b==='P'?await mod.Renderer.createAsync(canvas,compile):
  await mod.WebGpuRenderer.create(canvas,{mobileMode:'balanced',traversal:'compat'});
 const initMs=now()-tick;
 mark('adapter');
 const g=r.gl, adapter=b==='P'?{}:{...r.info.adapter};
 if(b==='P'){
  const ext=g.getExtension('WEBGL_debug_renderer_info');
  adapter.description=ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER);
  adapter.vendor=ext?g.getParameter(ext.UNMASKED_VENDOR_WEBGL):g.getParameter(g.VENDOR);
  adapter.antialias=g.getContextAttributes().antialias;
  adapter.version=g.getParameter(g.VERSION);
 }else{
  if(r.info.traversal!=='threaded-compat'||r.info.traversalDetail!=='directional-xz-ropes'||r.info.mobileMode!=='balanced')
   throw Error('Se exige R compatible direccional equilibrada');
 }
 window.cleanup=()=>{r.dispose();if(g)g.getExtension('WEBGL_lose_context')?.loseContext()};
 window.draw=async spp=>{
  mark('frame');
  if(document.hidden)throw Error('Pestaña oculta');
  const t0=now(), frame=f.frame(c.t), frameMs=now()-t0;
  if(frame.time!==c.t||!equalPose(frame.camera,c.camera))throw Error('Pose distinta');
  assertFiniteDryFilmFrame(f,frame);
  let t=now(),detail,verification,verifyMs,presentMs,prepMs,renderMs;
  if(b==='P'){
   mark('prepare');await r.prepareFrameAsync(frame,compile);mark('prepare');g.finish();prepMs=now()-t;t=now();
   mark('render');detail=r.render(frame,{quality:'auto'});g.finish();
   const pixel=new Uint8Array(4);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,pixel);renderMs=now()-t;
   if(g.isContextLost()||g.getError()!==g.NO_ERROR||g.drawingBufferWidth!==width||g.drawingBufferHeight!==height)
    throw Error('WebGL2: error, pérdida o tamaño distinto');
   if(!!detail.extendedLighting!==c.ext||detail.extendedLightingLocalShadows||
      (c.finite&&detail.finiteVolumePreview!=='unavailable'))throw Error('Ruta P inesperada');
  }else{
   mark('prepare');await r.setFrame(frame,{width,height,reuseKey:null});
   await r.device.queue.onSubmittedWorkDone();prepMs=now()-t;
   if(r.samples||r.outputSamples||r.width!==width||r.height!==height||r.info.geometryReused||
     !!r.info.finiteVolume!==c.finite||!!r.info.gaussianBloom!==c.gaussian||
     !!r.info.extendedLighting!==c.ext||r.info.pointLightCount!==c.lights||
     r.info.triangleCount!==c.triangles||c.ext&&(!r.info.extendedLightingLocalShadows||r.info.lightingUniformBytes!==816))
     throw Error('Dimensiones, pack o ruta R distintos');
   t=now();mark('render');await r.sample(spp,{filter:true,present:false});
   await r.device.queue.onSubmittedWorkDone();renderMs=now()-t;
   if(r.samples!==spp||r.outputSamples!==spp||!r.isUsable)throw Error('Acumulación o filtro incompletos');
   t=now();mark('verify');verification=await r.verifyFrame();verifyMs=now()-t;
   if(verification.status!=='ok'||verification.maskStatus!=='match')throw Error('Máscara sin acreditar '+JSON.stringify(verification));
   t=now();mark('present');await r.present();await r.device.queue.onSubmittedWorkDone();presentMs=now()-t;
   detail={...r.info};
  }
  const frameWallMs=now()-t0;
  if(document.hidden||canvas.width!==width||canvas.height!==height)throw Error('Visibilidad o resolución inválida');
  t=now();mark('capture');
  const blob=b==='P'?await new Promise(ok=>canvas.toBlob(ok,'image/png')):await r.capture();
  if(!blob||(g?g.isContextLost():!r.isUsable))throw Error('Captura inválida');
  const captureMs=now()-t;
  const png=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onerror=fail;
   reader.onload=()=>ok(reader.result.split(',')[1]);reader.readAsDataURL(blob)});
  return {png,frameMs,prepMs,renderMs,verifyMs,presentMs,frameWallMs,captureMs,
   buildMs:detail.buildMs,uploadAndBuildMs:detail.uploadAndBuildMs,traceMs:detail.totalTraceMs,
   filterMs:detail.totalFilterMs,sceneBytes:detail.sceneBytes,frameStorageBytes:detail.frameStorageBytes,
   cpuSubmitMs:detail.cpuMs,meshUploadBytes:detail.meshCache?.uploadedBytes,meshBytes:detail.meshCache?.bytes,jsHeapBytes:performance.memory?.usedJSHeapSize??null,
   tracePerSppMs:b==='R'?detail.totalTraceMs/spp:null,verification,detail};
 };
 mark('ready');
 // Device/pipeline startup is once per case. Keep the optional timings local;
 // the existing public CineBench schema only projects its allowlisted fields.
 return {adapter,importMs,initMs,backend:b==='P'?'WebGL2':r.info.backend,userAgent:navigator.userAgent,
  startupTimings:b==='R'?r.info.startupTimings??null:null};
}"""

def dump(path, value):
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2,allow_nan=False,default=str)+'\n',encoding='utf8')

def run(*cmd):
    p=subprocess.run(cmd,capture_output=True,text=True,encoding='utf8',errors='replace')
    if p.returncode:
        raise RuntimeError(p.stderr[-2500:] or p.stdout[-1200:] or f'Error {p.returncode} en {cmd[0]}')
    return p.stdout.strip()

def parse():
    p=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    p.add_argument('--preflight',action='store_true',help='Solo validar packs y HTTP, sin navegador')
    p.add_argument('--suite',choices=['smoke','core','full'],default='core')
    p.add_argument('--size',default='640x360')
    p.add_argument('--spp',type=int,default=4)
    p.add_argument('--reference',type=int,help='SPP de referencia R. Por defecto el doble, 0 desactiva')
    p.add_argument('--repeat',type=int,default=5)
    p.add_argument('--warmup',type=int,default=1)
    p.add_argument('--motion',type=int,default=5,help='Poses TRANSFER desde 0.30 s a 25 fps, 0 desactiva')
    p.add_argument('--only',nargs='+',help='IDs exactos de las cartas, opcionalmente transfer')
    p.add_argument('--out',type=Path,help='Carpeta nueva fuera del repo; por defecto ~/CineForge-benchmarks (o CINEBENCH_OUT_DIR)')
    p.add_argument('--channel',default='auto',choices=['auto','chrome','msedge','chromium'])
    p.add_argument('--timeout',type=int,default=240,help='Segundos por inicialización o fotograma')
    p.add_argument('--allow-software',action='store_true',help='Incluir adaptadores software o indeterminados en diagnóstico separado')
    p.add_argument('--nvidia',action=argparse.BooleanOptionalAction,default=None,help='Registrar nvidia-smi global cada segundo, separado por GPU')
    p.add_argument('--reverse',action='store_true',help='Invertir orden de cartas y motores')
    a=p.parse_args()
    if a.reference is None:a.reference=2*a.spp if a.spp<=2048 else 0
    if a.nvidia is None:a.nvidia=bool(shutil.which('nvidia-smi'))
    if not re.fullmatch(r'[1-9]\d*x[1-9]\d*',a.size):p.error('Usa ANCHOxALTO')
    a.width,a.height=map(int,a.size.split('x'))
    if a.width*9!=a.height*16 or a.width>1920 or a.width<160:p.error('Banco 16:9 entre 160x90 y 1920x1080')
    if not (1<=a.spp<=4096 and (a.reference==0 or a.spp<a.reference<=4096)):p.error('SPP o referencia inválidos')
    if a.repeat<2 or a.warmup<1 or a.timeout<1 or not 0<=a.motion<=233:p.error('Mínimo 2 repeticiones, 1 calentamiento, 1 s de espera. Poses 0–233')
    return a

def detect(a,b):
    s=' '.join(str(x) for x in a.values()).lower()
    if a.get('isFallbackAdapter') or re.search(r'swiftshader|llvmpipe|lavapipe|software|basic render|softpipe|\bwarp\b|\bcpu\b',s):
        return 'software'
    if (b=='P' or a.get('isFallbackAdapter') is False) and re.search(r'nvidia|geforce|quadro|radeon|amd|intel|apple|adreno|mali|qualcomm|arm |arc\b',s):
        return 'hardware_probable'
    return 'indeterminado'

def prepare(a,out):
    log={'dateUTC':datetime.now(timezone.utc).isoformat(),'host':platform.platform(),'python':sys.version,
         'args':vars(a),'node':run(NODE,'-v'),'expected':SHA,'gpuCertified':False,
         'scriptSHA256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
    try:
        log.update(commit=run('git','rev-parse','HEAD'),branch=run('git','branch','--show-current'),
                   trackedChanges=run('git','diff','--name-only','HEAD','--','src','scripts','examples','package.json'),
                   trees={k:run('git','rev-parse','HEAD:./'+k) for k in BASE_TREES})
    except (RuntimeError,FileNotFoundError):
        log['git']='sin acreditar'
    log['referenceEngine']=log.get('trees')==BASE_TREES and not log.get('trackedChanges')
    if not log['referenceEngine']:
        print('Revisión local o sin verificar. No atribuir los datos al motor de referencia.')
    dump(out/'manifest.json',log)
    payload=json.dumps(dict(modules=MODULES,width=a.width,height=a.height,motion=a.motion))
    checks=json.loads(run(NODE,'--input-type=module','-e',PREFLIGHT,payload))
    cases=checks.pop('cases')
    ids=set(a.only or (SMOKE if a.suite=='smoke' else CORE if a.suite=='core' else [c['id'] for c in cases]))
    if a.motion and not a.only:ids.add('transfer')
    unknown=ids-{c['id'] for c in cases}
    if unknown:raise ValueError(f'No encontrado o desactivado: {unknown}')
    selected=[c for c in cases if c['id'] in ids]
    if a.reverse:selected.reverse()
    log.update(checks,validated=len(cases),cases=selected)
    dump(out/'manifest.json',log)
    print(f"Validados {len(cases)} packs en CPU. Seleccionadas {len(selected)} poses. Motor de referencia: {log['referenceEngine']}",flush=True)
    return log

def append(path,row):
    with path.open('a',encoding='utf8') as fp:
        fp.write(json.dumps(row,ensure_ascii=False,allow_nan=False)+'\n')

@contextmanager
def telemetry(a,out,errors):
    if not a.nvidia:
        yield
        return
    stop=threading.Event()
    fields='index,name,driver_version,memory.used,memory.total,utilization.gpu,temperature.gpu,clocks.sm'
    def sample():
        with (out/'nvidia.csv').open('w',newline='',encoding='utf8') as fp:
            w=csv.writer(fp)
            w.writerow(['startUTC','endUTC',*fields.split(',')])
            while not stop.is_set():
                try:
                    t=datetime.now(timezone.utc).isoformat()
                    result=subprocess.run(['nvidia-smi','--query-gpu='+fields,'--format=csv,noheader,nounits'],
                                          check=True,timeout=6,capture_output=True,text=True)
                    end=datetime.now(timezone.utc).isoformat()
                    for values in csv.reader(result.stdout.splitlines(),skipinitialspace=True):
                        if len(values)!=8:raise ValueError('Respuesta nvidia-smi inválida')
                        w.writerow([t,end,*values])
                    fp.flush()
                except Exception as e:
                    errors.append(dict(reason='Telemetría NVIDIA no disponible: '+str(e)))
                    return
                stop.wait(1)
    thread=threading.Thread(target=sample,daemon=True)
    thread.start()
    try:yield
    finally:
        stop.set()
        thread.join()

# Local-only diagnostics. The public sanitizer counts errors and never copies
# phase, category, stage or raw reason text into the result schema.
BENCHMARK_BROWSER_STAGES = {'import','renderer-init','webgl-base-shaders',
    'webgl-optional-shaders','adapter','ready','frame','prepare','render','verify','present','capture'}

def local_case_error(e,phase,iteration=None,browser_stage=None):
    reason=str(e) or type(e).__name__
    if isinstance(e,(TimeoutError,asyncio.TimeoutError)):category='deadline'
    elif 'La compilación GLSL sigue pendiente' in reason:category='shader_compile_timeout'
    elif 'contexto perdido' in reason.lower() or 'context_lost_webgl' in reason.lower():category='context_lost'
    elif any(m in reason for m in ['No WebGPU adapter','WebGPU unavailable','WebGL2 is required','Adaptador ']):category='adapter_unavailable'
    elif 'Pestaña oculta' in reason or 'Visibilidad o resolución inválida' in reason:category='visibility_or_size'
    elif 'Ruta P inesperada' in reason or 'Dimensiones, pack o ruta R distintos' in reason:category='route_mismatch'
    elif 'PNG inválido' in reason or 'Captura inválida' in reason:category='capture_invalid'
    elif 'CineForge link (' in reason:category='shader_link'
    else:category='other'
    record=dict(reason=reason,phase=phase,category=category)
    if iteration is not None:record['iteration']=iteration
    if isinstance(browser_stage,str) and browser_stage in BENCHMARK_BROWSER_STAGES:record['browserStage']=browser_stage
    return record

async def measure(a,out,log,rows,errors):
    from playwright.async_api import async_playwright
    from PIL import Image
    from io import BytesIO
    async with async_playwright() as pw:
        channels=['chrome','msedge','chromium'] if a.channel=='auto' else [a.channel]
        for channel in channels:
            try:
                if channel=='chromium' and not Path(pw.chromium.executable_path).is_file() and a.channel=='auto':
                    print('Instalando Chromium en la caché de Playwright…',flush=True)
                    subprocess.run([sys.executable,'-m','playwright','install','chromium'],check=True)
                browser=await pw.chromium.launch(channel=channel,headless=False,
                    ignore_default_args=['--enable-unsafe-swiftshader'])
                log['channel']=channel
                break
            except Exception as e:
                if channel==channels[-1] or 'display' in str(e).lower():raise
                log.setdefault('unavailableBrowsers',[]).append(channel)
        log['browser']=browser.version
        dump(out/'manifest.json',log)
        ctx=await browser.new_context(device_scale_factor=1,viewport={'width':max(960,a.width),'height':max(600,a.height+40)})
        url=log['server']['url']
        # A local, empty HTML document, without the viewer or any implicit preview.
        async def route(req):
            if req.request.url==url+'cinebench-local.html':
                await req.fulfill(content_type='text/html',body='<!doctype html><meta charset=utf-8><title>CineForge · medición local</title><body></body>')
            elif req.request.url.startswith(url):await req.continue_()
            else:await req.abort()
        await ctx.route('**/*',route)
        disabled={}
        for j,c in enumerate(log['cases']):
            original_index=len(log['cases'])-1-j if a.reverse else j
            for b in ('RP' if (original_index%2==1) ^ a.reverse else 'PR'):
                key=c['key']
                if b in disabled:
                    errors.append(dict(key=key,b=b,reason=disabled[b],skipped=True))
                    continue
                page=await ctx.new_page()
                info={}
                phase='navigation';i=None
                print(key,b,flush=True)
                try:
                    await page.goto(url+'cinebench-local.html')
                    await page.bring_to_front()
                    phase='initialization'
                    info=await asyncio.wait_for(page.evaluate(INIT,dict(c=c,b=b,width=a.width,height=a.height,timeoutMs=a.timeout*1000)),a.timeout)
                    kind=detect(info['adapter'],b)
                    info['kind']=kind
                    if kind!='hardware_probable' and not a.allow_software:
                        disabled[b]=f'Adaptador {kind}, excluido'
                        raise RuntimeError(disabled[b])
                    phases=[('warm',i) for i in range(a.warmup)]+[('run',i) for i in range(a.repeat)]
                    if a.reference and b=='R':phases.append(('ref',0))
                    for phase,i in phases:
                        spp=(a.reference if phase=='ref' else a.spp) if b=='R' else None
                        startUTC=datetime.now(timezone.utc).isoformat()
                        start=time.perf_counter()
                        row=await asyncio.wait_for(page.evaluate('n=>window.draw(n)',spp),a.timeout)
                        data=base64.b64decode(row.pop('png'),validate=True)
                        hostMs=1000*(time.perf_counter()-start)
                        endUTC=datetime.now(timezone.utc).isoformat()
                        with Image.open(BytesIO(data)) as im:
                            if im.size!=(a.width,a.height) or im.format!='PNG':raise ValueError('PNG inválido')
                            im.verify()
                        path=out/f'{key}_{b}_{phase}{i}.png'
                        start=time.perf_counter()
                        if phase!='warm':path.write_bytes(data)
                        disk=1000*(time.perf_counter()-start) if phase!='warm' else None
                        row.update(key=key,width=a.width,height=a.height,startUTC=startUTC,endUTC=endUTC,t=c['t'],b=b,spp=spp,phase=phase,i=i,hostMs=hostMs,diskMs=disk,
                            pngBytes=len(data),sha256=hashlib.sha256(data).hexdigest(),
                            path=path.name if phase!='warm' else None,**info)
                        append(out/'raw.jsonl',row)
                        rows.append(row)
                except Exception as e:
                    reason=str(e) or type(e).__name__
                    if any(m in reason for m in ['No WebGPU adapter','WebGPU unavailable','WebGL2 is required']):
                        disabled[b]=reason
                    try:
                        stage=await asyncio.wait_for(page.evaluate('()=>window.cinebenchStage??null'),min(2,a.timeout))
                    except Exception:stage=None
                    errors.append(dict(key=key,b=b,**local_case_error(e,phase,i,stage),**info))
                    dump(out/'errors.json',errors)
                    print('INCOMPLETO',reason[:300],flush=True)
                finally:
                    try:await asyncio.wait_for(page.evaluate('()=>window.cleanup?.()'),5)
                    except Exception:pass
                    await page.close()
        await browser.close()

def stats(values):
    seq=sorted(values)
    return {'p50':statistics.median(seq),'p95':seq[math.ceil(.95*len(seq))-1],'max':seq[-1]}

STARTUP_FIELDS=('adapterMs','deviceMs','contextMs','shaderSourceMs','shaderModuleMs','traceInfoMs','presentInfoMs','tracePipelineMs','presentPipelineMs','totalMs')

def summarize(a,out,rows):
    groups={}
    for r in rows:
        if r['phase']=='run':groups.setdefault((r['key'],r['b']),[]).append(r)
    result=[]
    fields='frameMs prepMs buildMs uploadAndBuildMs renderMs traceMs filterMs tracePerSppMs verifyMs presentMs frameWallMs captureMs hostMs diskMs sceneBytes frameStorageBytes cpuSubmitMs meshUploadBytes meshBytes jsHeapBytes pngBytes'.split()
    for (key,b),group in groups.items():
        first=group[0]
        record=dict(key=key,b=b,t=first['t'],size=a.size,adapter=json.dumps(first['adapter'],sort_keys=True),kind=first['kind'],spp=first['spp'],n=len(group),
                    complete=len(group)==a.repeat,initMs=first['initMs'],importMs=first['importMs'])
        # One cold receipt per series, not one observation per warmed frame.
        startup=first.get('startupTimings')
        if b=='R' and isinstance(startup,dict):
            for field in STARTUP_FIELDS:
                ms=startup.get(field)
                if type(ms) in (float,int) and math.isfinite(ms) and ms>=0:
                    record['startup_'+field]=ms
        for field in fields:
            values=[r[field] for r in group if isinstance(r.get(field),(int,float))]
            if len(values)==len(group):
                record.update({field+'_'+k:v for k,v in stats(values).items()})
        stages=['frameMs','prepMs','captureMs']+(['traceMs','filterMs','verifyMs','presentMs'] if b=='R' else ['renderMs'])
        record['largestMeasuredStage']=max(stages,key=lambda x:record.get(x+'_p50',-1))
        result.append(record)
    if result:
        with (out/'summary.csv').open('w',newline='',encoding='utf8') as fp:
            w=csv.DictWriter(fp,fieldnames=list(dict.fromkeys(k for r in result for k in r)))
            w.writeheader();w.writerows(result)
    return {(r['key'],r['b']):r for r in result if r['complete']}

def visual(a,out,log,rows,summary,errors):
    import numpy as np
    from PIL import Image
    from importlib.util import spec_from_file_location,module_from_spec
    spec=spec_from_file_location('quality','scripts/image_quality_review.py')
    quality=module_from_spec(spec);spec.loader.exec_module(quality)
    items={(r['key'],r['b'],r['phase'],r['i']):r for r in rows}
    def path(k,b,i=0,phase='run'):return out/items[k,b,phase,i]['path']
    def rgb(p):
        with Image.open(p) as im:return np.asarray(im.convert('RGB'),dtype=np.float32)
    def roi(k):
        if k.startswith(V):return [.35,.32,.65,.76]
        if k.startswith('transfer-'):return [.18,.17,.82,.83]
        return [.46,.47,.54,.59]
    def delta(k,x,y):
        d=y-x
        v=np.abs(d)
        luma=d@np.array([.2126,.7152,.0722],np.float32)
        x0,y0,x1,y1=np.rint(np.array(roi(k))*[a.width,a.height,a.width,a.height]).astype(int)
        return dict(maeRGB=float(v.mean()),p95AbsRGB=float(np.percentile(v,95)),maxAbsRGB=float(v.max()),
                    changedFraction=float(np.mean(v.max(axis=2)>0)),deltaLuma=float(luma.mean()),
                    roi=roi(k),roiDeltaLuma=float(luma[y0:y1,x0:x1].mean()))
    def compatible(k,h,b):
        return all((n,b) in summary for n in (k,h)) and items[k,b,'run',0]['adapter']==items[h,b,'run',0]['adapter']
    review={'units':'RGB de pantalla 0–255. Delta = segundo menos primero. Sin aprobación visual.',
            'repeat':{},'P_to_R':{},'controls':[],'motion':[],'noise':{}}
    for c in log['cases']:
        k=c['key']
        for b in 'PR':
            if (k,b) not in summary:continue
            base=rgb(path(k,b))
            review['repeat'][k+'_'+b]=[delta(k,base,rgb(path(k,b,i))) for i in range(1,a.repeat)]
            if not np.any(base!=base[0,0]):errors.append(dict(key=k,b=b,reason='Imagen uniforme, revisar'))
        if (k,'P') in summary and (k,'R') in summary:
            note=f"{c['id']} t={c['t']} s, misma cámara, {a.size}, P raster, R {a.spp} spp. P sin sombra local, sin volumen finito ni Gaussian físico."
            review['P_to_R'][k]=delta(k,rgb(path(k,'P')),rgb(path(k,'R')))
            quality.run({'P':path(k,'P'),'R':path(k,'R')},out/('quality-'+k),
                [{'label':'Subject','box':roi(k)},{'label':'Surroundings','box':[.1,.24,.9,.79]}],note)
        if (k,'R') in summary and (k,'R','ref',0) in items:
            ref=path(k,'R',phase='ref')
            review['noise'][k]=delta(k,rgb(ref),rgb(path(k,'R')))
            run(sys.executable,'scripts/noise_review.py','--candidate',path(k,'R'),'--reference',ref,
                '--candidate-spp',str(a.spp),'--reference-spp',str(a.reference),'--film',c['id'],'--time',str(c['t']),
                '--seed-note','Renderer default sequence, reset at sample 0, same pose',
                '--match-note','Same R route, camera, geometry, settings and spatial filter. SPP varies.',
                '--temporal-a',path(k,'R'),'--temporal-b',path(k,'R',1),
                '--temporal-mode','fixed_pose_same_seed','--temporal-note','Same sample indices, repeated setFrame',
                '--out',out/('noise-'+k))
    pairs=[(E+'legacy8',E+'9-on'),(E+'9-on',E+'16-on'),(E+'9-off',E+'9-on'),(E+'16-off',E+'16-on'),
           (E+'spot-dark',E+'spot-center'),(E+'spot-outside',E+'spot-penumbra'),
           (E+'spot-penumbra',E+'spot-center'),(E+'spot-center',E+'spot-blocked'),
           (G+'spot-center-gaussian',G+'spot-blocked-gaussian'),
           (V+'spot-open-on',V+'spot-near-blocker-on'),(V+'spot-open-on',V+'spot-beyond-emitter-on'),
           (V+'combined-off',V+'combined-disabled')]
    pairs += [(G+'spot-center-off',G+'spot-center-'+m) for m in ['zero','underflow']]
    pairs += [(G+x+'-off',G+x+'-gaussian') for x in ['spot-center','spot-blocked','spot-dark','9-lit','16-lit','9-dark','16-dark']]
    pairs += [(G+x+'-dark-gaussian',G+x+'-lit-gaussian') for x in ['9','16']]
    pairs += [(V+x+'-off',V+x+'-on') for x in ['spot-open','spot-near-blocker','spot-beyond-emitter','spot-away','spot-off','combined','multi']]
    pairs += [(V+x+'-on',V+x+'-on-'+y) for x in ['combined','multi'] for y in ['zero','default','diagnostic']]
    for k,h in pairs:
        for b in 'PR':
            if not compatible(k,h,b):continue
            old,new=summary[k,b],summary[h,b]
            differences={f:new[f]-old[f] for f in old if f.endswith('_p50') and f in new}
            review['controls'].append(dict(before=k,after=h,b=b,deltaMedian=differences,
                pixels=delta(k,rgb(path(k,b)),rgb(path(h,b)))))
    for i in range(1,a.motion):
        k,h=f'transfer-{i-1}',f'transfer-{i}'
        for b in 'PR':
            if not compatible(k,h,b):continue
            x,y=rgb(path(k,b)),rgb(path(h,b))
            change=dict(before=k,after=h,b=b,motionIncluded=delta(h,x,y))
            if b=='R' and all((v,'R','ref',0) in items for v in (k,h)):
                change['residualChange']=delta(h,x-rgb(path(k,b,phase='ref')),y-rgb(path(h,b,phase='ref')))
            review['motion'].append(change)
    dump(out/'visual.json',review)
    return review

def main():
    a=parse()
    try:require_benchmarks_checkout()
    except ValueError as e:sys.exit(str(e))
    try:out=validated_benchmarks_path(a.out or default_benchmarks_root()/datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
    except ValueError as e:sys.exit(str(e))
    out.mkdir(parents=True,exist_ok=False)
    print(out,flush=True)
    rows,errors=[],[]
    log,summary,review={},{},{}
    try:
        log=prepare(a,out)
        if a.preflight:
            print('Solo preflight. No se ha renderizado.');return 0
        import numpy, PIL, playwright.async_api
        from importlib.metadata import version
        log['dependencies']={k:version(k) for k in ['numpy','Pillow','playwright']}
        dump(out/'manifest.json',log)
        try:
            with telemetry(a,out,errors):asyncio.run(measure(a,out,log,rows,errors))
        finally:summary=summarize(a,out,rows)
        review=visual(a,out,log,rows,summary,errors)
        if len(summary)!=len(log['cases'])*2:errors.append({'reason':'Matriz incompleta'})
        if any(s['kind']!='hardware_probable' for s in summary.values()):
            errors.append({'reason':'Solo diagnóstico. Hay adaptadores software o sin identificar'})
    except Exception as e:
        errors.append(dict(reason=str(e) or type(e).__name__,trace=traceback.format_exc()))
    finally:
        dump(out/'errors.json',errors)
        if not a.preflight:
            write_report(out,log,summary,review,errors)
    if errors:
        print('INCOMPLETO o diagnóstico. Consulta errors.json.',errors[0]['reason'][:450],file=sys.stderr)
        return 2
    print('Matriz terminada. Revisión visual y confirmación de hardware pendientes.')
    return 0

if __name__=='__main__':sys.exit(main())
