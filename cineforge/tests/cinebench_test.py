"""Pruebas del banco sin navegador, hardware ni dependencias de Python externas."""
import json
import asyncio
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
import tempfile
import stat
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import uuid
import sys
import subprocess

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from cinebench import detect, stats, summarize, default_benchmarks_root, benchmark_checkout_roots, validated_benchmarks_path, ambiguous_windows_path, linked_or_reparse, INIT, NODE, local_case_error, measure
from cinebench_report import ranking, write_report

class BenchTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out=Path(tmp.name)

    def test_browser_syntax(self):
        subprocess.run([NODE,'--check'],input='const init='+INIT,text=True,check=True)

    def test_preview_timeout_and_local_stage_in_actual_browser_entry(self):
        # Exercise the exact INIT JS against the actual Renderer and fixture
        # routes with deterministic KHR completion and a synthetic clock.
        # This is not a GPU performance benchmark or a driver reproduction.
        subprocess.run([NODE,'--input-type=module','-e',r"""
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {Renderer} from './src/renderer.js';
import {fakeGL} from './tests/public-raster-init-gl.mjs';
import {films} from './examples/extended-lighting-regression.js';
globalThis.location={origin:pathToFileURL(process.cwd()).href};
globalThis.FileReader=class { readAsDataURL(){this.result='data:image/png;base64,xyz';this.onload();} };
const init=eval(process.argv[1]), nativeNow=Date.now;
const create=Renderer.createAsync,prepare=Renderer.prototype.prepareFrameAsync;
async function probe(id,slowStage,timeoutMs,shouldPass){
 const m=fakeGL(),calls=[];let elapsed=0,baseElapsed=0,optionalElapsed=0;
 m.canvas.style={};m.g.getContextAttributes=()=>({antialias:false});m.g.drawingBufferWidth=640;m.g.drawingBufferHeight=360;
 globalThis.window={};globalThis.document={hidden:false,body:{replaceChildren(){}},createElement:()=>m.canvas};
 const f=films.find(f=>f.id===id),frame=f.frame(2),c={id,mod:'extended-lighting-regression.js',t:2,camera:frame.camera,ext:frame.lights.length>8,finite:false};
 Date.now=()=>elapsed;
 function simulate(stage,opts){
  calls.push([stage,opts?.maxWaitMs]);assert.equal(opts?.maxWaitMs,timeoutMs);
  m.complete(stage!==slowStage);return {...opts,yieldToMain:async ms=>{
   if(ms===8){elapsed+=10000;if(stage==='base')baseElapsed+=10000;else optionalElapsed+=10000;
    if((stage==='base'?baseElapsed:optionalElapsed)>=70000)m.complete(true);}
  }};
 }
 Renderer.createAsync=(canvas,opts)=>create.call(Renderer,canvas,simulate('base',opts));
 Renderer.prototype.prepareFrameAsync=function(frame,opts){return prepare.call(this,frame,simulate('optional',opts));};
 try{
  const run=async()=>{await init({c,b:'P',width:640,height:360,timeoutMs});return await window.draw(null);};
  if(shouldPass){const row=await run();assert.equal(!!row.detail.extendedLighting,c.ext);assert.equal(row.detail.localLights,frame.lights.length);assert.equal(elapsed,70000);assert.equal(window.cinebenchStage,'capture');assert.deepEqual(calls.map(x=>x[0]),['base','optional']);}
  else{await assert.rejects(run(),/compilación GLSL sigue pendiente/);assert.equal(elapsed,60000);assert.equal(window.cinebenchStage,slowStage==='base'?'webgl-base-shaders':'webgl-optional-shaders');}
 }finally{window.cleanup?.();assert.equal(m.snapshot().deletedPrograms,m.snapshot().programs);Date.now=nativeNow;Renderer.createAsync=create;Renderer.prototype.prepareFrameAsync=prepare;}
}
for(const [id,stage] of [['extended-local-legacy8','base'],['extended-local-9-off','optional']]){
 await probe(id,stage,240000,true);await probe(id,stage,60000,false);await probe(id,stage,undefined,false);
}
""",INIT],cwd=ROOT,check=True,timeout=30)

    def test_measure_preserves_outer_deadlines_and_local_case_phase(self):
        # Fake browser bridge: pass the same budget into INIT and keep the
        # whole initialization and every draw inside the outer deadline.
        outer=[];browser_calls=[]
        class Page:
            async def goto(self,url):pass
            async def bring_to_front(self):pass
            async def close(self):pass
            async def evaluate(self,script,payload=None):
                if script==INIT:
                    browser_calls.append(('init',payload['b'],payload['timeoutMs']))
                    if payload['b']=='R':raise TimeoutError()
                    return {'adapter':{'vendor':'NVIDIA'},'initMs':1,'importMs':2}
                if script=='n=>window.draw(n)':
                    browser_calls.append(('draw',payload))
                    raise RuntimeError('La compilación GLSL sigue pendiente')
                if 'window.cinebenchStage' in script:return 'webgl-optional-shaders'
                return None
        class Context:
            async def route(self,*args):pass
            async def new_page(self):return Page()
        class Browser:
            version='mock'
            async def new_context(self,**kwargs):return Context()
            async def close(self):pass
        class Playwright:
            async def launch(self,**kwargs):return Browser()
            async def __aenter__(self):return SimpleNamespace(chromium=self)
            async def __aexit__(self,*args):pass
        async def timed(awaitable,timeout):
            outer.append(timeout)
            return await awaitable
        a=SimpleNamespace(channel='chrome',width=640,height=360,reverse=False,timeout=137,
            allow_software=False,warmup=1,repeat=2,reference=8,spp=4)
        errors=[];rows=[];cases=[{'key':'extended-local-9-off'}]
        with patch.dict(sys.modules,{'playwright.async_api':SimpleNamespace(async_playwright=Playwright),
                'PIL':SimpleNamespace(Image=None)}),patch('cinebench.asyncio.wait_for',side_effect=timed),redirect_stdout(StringIO()):
            asyncio.run(measure(a,self.out,{'cases':cases,'server':{'url':'http://local.invalid/'}},rows,errors))
        self.assertEqual(browser_calls,[('init','P',137000),('draw',None),('init','R',137000)])
        self.assertEqual(outer,[137,137,2,5,137,2,5])
        self.assertEqual(len(errors),2);self.assertEqual(rows,[])
        self.assertEqual((errors[0]['phase'],errors[0]['iteration'],errors[0]['category']),('warm',0,'shader_compile_timeout'))
        self.assertEqual((errors[1]['phase'],errors[1]['category']),('initialization','deadline'))

    def test_local_diagnostic_categories(self):
        self.assertEqual(local_case_error(TimeoutError(),'initialization',browser_stage='webgl-base-shaders'),
                         dict(reason='TimeoutError',phase='initialization',category='deadline',browserStage='webgl-base-shaders'))
        self.assertEqual(local_case_error(asyncio.TimeoutError(),'warm')['category'],'deadline')
        self.assertEqual(local_case_error(RuntimeError('La compilación GLSL sigue pendiente'),'warm',0,'webgl-optional-shaders')['category'],'shader_compile_timeout')
        self.assertEqual(local_case_error(RuntimeError('Ruta P inesperada'),'run',1,'render')['category'],'route_mismatch')
        self.assertEqual(local_case_error(RuntimeError('Pestaña oculta'),'run',1,'frame')['category'],'visibility_or_size')
        self.assertEqual(local_case_error(RuntimeError('No WebGPU adapter'),'initialization')['category'],'adapter_unavailable')
        self.assertNotIn('browserStage',local_case_error(RuntimeError('private'),'ref',0,{'not':'a stage'}))

    def test_detection(self):
        self.assertEqual(detect({'vendor':'Intel','description':'SwiftShader'},'P'),'software')
        self.assertEqual(detect({'vendor':'Intel','isFallbackAdapter':True},'R'),'software')
        self.assertEqual(detect({'vendor':'NVIDIA','isFallbackAdapter':False},'R'),'hardware_probable')
        self.assertEqual(detect({},'R'),'indeterminado')

    def test_quantiles(self):
        self.assertEqual(stats(range(1,21)),dict(p50=10.5,p95=19,max=20))

    def test_groups_and_nested_cost(self):
        args=type('Options',(),dict(size='160x90',repeat=2))
        rows=[dict(key='case',b='R',t=2,phase=phase,adapter={},kind='hardware_probable',
                   spp=4,initMs=30,importMs=10,frameWallMs=100,renderMs=90,traceMs=x,filterMs=40,
                   prepMs=10,buildMs=9,uploadAndBuildMs=10)
              for phase,x in [('warm',900),('run',49),('run',51),('ref',600)]]
        self.assertFalse(summarize(args,self.out,rows[:2]))
        summary=summarize(args,self.out,rows)
        top=ranking(list(summary.values()))
        self.assertEqual(top[0][:2],('traceMs',50))
        self.assertEqual(len(top),3)
        with redirect_stdout(StringIO()):
            write_report(self.out,{},summary,{},[])
        report=(self.out/'diagnostico.md').read_text(encoding='utf8')
        self.assertIn('Trazado',report)
        self.assertNotIn('Sin mediciones WebGPU',report)

    def test_local_startup_receipt_counted_once_per_case_without_nested_stage(self):
        args=SimpleNamespace(size='160x90',repeat=2)
        rows=[]
        for key,init,trace in [('a',100,70),('b',200,140)]:
            for phase in ('warm','run','run'):
                row=dict(key=key,b='R',t=2,phase=phase,adapter={},kind='hardware_probable',
                         spp=4,initMs=init,importMs=10,frameWallMs=100,renderMs=90,traceMs=42,
                         filterMs=40,prepMs=10,startupTimings={'tracePipelineMs':trace,
                           'adapterMs':3,'traceInfoMs':None,'presentInfoMs':float('inf'),'notAllowed':50})
                rows.append(row)
        summary=summarize(args,self.out,rows)
        a=summary[('a','R')]
        self.assertEqual(a['startup_tracePipelineMs'],70)
        self.assertEqual(a['startup_adapterMs'],3)
        self.assertNotIn('startup_traceInfoMs',a)
        self.assertNotIn('startup_presentInfoMs',a)
        self.assertNotIn('startup_notAllowed',a)
        self.assertEqual(ranking(list(summary.values()))[0][:2],('traceMs',42))
        with redirect_stdout(StringIO()):
            write_report(self.out,{},summary,{},[])
        report=(self.out/'diagnostico.md').read_text(encoding='utf8')
        self.assertIn('mediana 150.000 ms, rango 100.000–200.000 ms (n=2)',report)
        self.assertIn('| Pipeline de trazado | 105.000 |',report)
        self.assertNotIn('| Info WGSL de trazado |',report)
        self.assertNotIn('| Info WGSL de presentación |',report)
        self.assertIn('No sumar las medianas ni agregarlas a initMs',report)
        header=(self.out/'summary.csv').read_text(encoding='utf8').splitlines()[0]
        self.assertIn('startup_tracePipelineMs',header)
        self.assertNotIn('startup_tracePipelineMs_p50',header)

    def test_unavailable_hardware(self):
        with redirect_stdout(StringIO()):
            write_report(self.out,{}, {('case','R'):{'kind':'software'}}, {},[{'reason':'software'}])
        report=(self.out/'diagnostico.md').read_text(encoding='utf8')
        self.assertIn('Sin mediciones WebGPU',report)
        self.assertNotIn('Primera comprobación',report)

    def test_telemetry_and_invalid_frames(self):
        (self.out/'nvidia.csv').write_text(
            'index,name,driver_version,memory.used,memory.total,utilization.gpu,temperature.gpu,clocks.sm\n'
            '0,fixture,test,12,40,N/A,N/A,N/A\n',encoding='utf8')
        errors=[dict(key='bad',b='R',reason='Imagen uniforme, revisar')]
        with redirect_stdout(StringIO()):
            write_report(self.out,{}, {('bad','R'):{'kind':'hardware_probable'}}, {},errors)
        report=(self.out/'diagnostico.md').read_text(encoding='utf8')
        self.assertIn('12 MiB',report)
        self.assertNotIn('Primera comprobación',report)
        self.assertNotIn('Temperatura entre',report)

    def test_default_benchmarks_root(self):
        import os
        old=os.environ.pop('CINEBENCH_OUT_DIR',None)
        try:
            self.assertEqual(default_benchmarks_root(),Path.home()/'CineForge-benchmarks')
            os.environ['CINEBENCH_OUT_DIR']=str(self.out/'custom-bench')
            self.assertEqual(default_benchmarks_root(),self.out/'custom-bench')
        finally:
            if old is None:os.environ.pop('CINEBENCH_OUT_DIR',None)
            else:os.environ['CINEBENCH_OUT_DIR']=old

    def test_output_path_scope(self):
        # Both server and whole checkout, not just paths ignored by Git.
        roots=benchmark_checkout_roots()
        self.assertIn(ROOT.resolve(),roots)
        for root in roots:
            p=root/('never-created-cinebench-fixture-'+uuid.uuid4().hex)
            with self.assertRaisesRegex(ValueError,'fuera del repositorio'):
                validated_benchmarks_path(p)
            self.assertFalse(p.exists())
        outside=self.out/'external-run'
        self.assertEqual(validated_benchmarks_path(outside),outside.resolve())
        self.assertFalse(outside.exists())

    def test_checkout_scope_fallback_requires_real_git_marker(self):
        outer=self.out/'outer';outer.mkdir();(outer/'.git').mkdir()
        repo=outer/'repo';repo.mkdir();(repo/'.git').mkdir()
        (repo/'.git/HEAD').write_text('ref: refs/heads/test\n',encoding='utf-8')
        server=repo/'cineforge';server.mkdir()
        with patch('cinebench.CINEFORGE_ROOT',server),patch('cinebench.subprocess.run',side_effect=FileNotFoundError):
            roots=benchmark_checkout_roots()
        self.assertIn(server.resolve(),roots)
        self.assertIn(repo.resolve(),roots)
        self.assertNotIn(outer.resolve(),roots)

    def test_output_path_aliases(self):
        # Actual symlink support varies on Windows. Do not require admin
        # privileges or silently call Windows junction creation.
        outside=self.out/'external';outside.mkdir()
        alias=self.out/'alias'
        try:alias.symlink_to(outside,target_is_directory=True)
        except OSError:self.skipTest('Host cannot create test symlink')
        with self.assertRaises(ValueError):validated_benchmarks_path(alias/'run')
        alias.unlink()
        alias.symlink_to(ROOT,target_is_directory=True)
        with self.assertRaises(ValueError):validated_benchmarks_path(alias/'run')
        with tempfile.TemporaryDirectory(dir=ROOT) as temp:
            inside=Path(temp)/'alias';inside.symlink_to(outside,target_is_directory=True)
            with self.assertRaises(ValueError):validated_benchmarks_path(inside/'run')
        self.assertFalse((outside/'run').exists())

    def test_windows_path_spellings_and_reparse_mock(self):
        for value in ('C:run','//?/C:/run','//./C:/run','C:/data/run:stream'):
            self.assertTrue(ambiguous_windows_path(value),value)
        for value in ('C:/data/run','//server/share/run','relative/run'):
            self.assertFalse(ambiguous_windows_path(value),value)
        # Portable tests of actual Windows stat flags, not actual Windows OS.
        self.assertTrue(linked_or_reparse(SimpleNamespace(st_mode=stat.S_IFDIR,st_file_attributes=0x400,st_reparse_tag=0)))
        self.assertTrue(linked_or_reparse(SimpleNamespace(st_mode=stat.S_IFDIR,st_file_attributes=0,st_reparse_tag=0xA0000003)))
        self.assertTrue(linked_or_reparse(SimpleNamespace(st_mode=stat.S_IFLNK)))
        self.assertFalse(linked_or_reparse(SimpleNamespace(st_mode=stat.S_IFDIR,st_file_attributes=0,st_reparse_tag=0)))

    def test_ambiguous_parent_path_rejected_without_write(self):
        with self.assertRaises(ValueError):
            validated_benchmarks_path(self.out/'one'/'..'/'never')
        self.assertFalse((self.out/'never').exists())

    def test_direct_wrong_checkout_cwd_fails_before_output(self):
        # A second checkout can have the expected engine entrypoint. A direct
        # invocation of runner A from cwd B must not run B's local server.
        other=self.out/'another-checkout'/'cineforge';(other/'src').mkdir(parents=True)
        (other/'src'/'webgpu-renderer.js').write_text('// synthetic',encoding='utf8')
        dest=other/'raw-result'
        p=subprocess.run([sys.executable,str(ROOT/'scripts/cinebench.py'),'--preflight','--out',str(dest)],cwd=other,
                         capture_output=True,text=True,timeout=30)
        self.assertNotEqual(p.returncode,0)
        self.assertIn('misma carpeta',p.stderr)
        self.assertFalse(dest.exists())

    def test_full_preflight(self):
        subprocess.run([sys.executable,'scripts/cinebench.py','--preflight','--suite','full',
                        '--out',str(self.out/'check')],cwd=ROOT,check=True,timeout=160)
        manifest=json.loads((self.out/'check'/'manifest.json').read_text(encoding='utf8'))
        self.assertEqual(manifest['validated'],59)
        cases=manifest['cases']
        self.assertEqual(len({c['key'] for c in cases}),59)
        self.assertEqual([x['t'] for x in cases if x['id']=='transfer'],[.3+i/25 for i in range(5)])
        self.assertTrue(all(c['t']==2 for c in cases if c['id']!='transfer'))
        self.assertFalse(manifest['gpuCertified'])

if __name__=='__main__':unittest.main()
