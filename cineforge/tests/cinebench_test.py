"""Pruebas del banco sin navegador, hardware ni dependencias de Python externas."""
import json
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
from cinebench import detect, stats, summarize, default_benchmarks_root, benchmark_checkout_roots, validated_benchmarks_path, ambiguous_windows_path, linked_or_reparse, INIT, NODE
from cinebench_report import ranking, write_report

class BenchTest(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out=Path(tmp.name)

    def test_browser_syntax(self):
        subprocess.run([NODE,'--check'],input='const init='+INIT,text=True,check=True)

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
