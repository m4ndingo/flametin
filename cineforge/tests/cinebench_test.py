"""Pruebas del banco sin navegador, hardware ni dependencias de Python externas."""
import json
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path
import tempfile
import unittest
import sys
import subprocess

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
from cinebench import detect, stats, summarize, default_benchmarks_root, INIT, NODE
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
            self.assertEqual(default_benchmarks_root(),ROOT/'benchmarks'/'runs')
            os.environ['CINEBENCH_OUT_DIR']=str(self.out/'custom-bench')
            self.assertEqual(default_benchmarks_root(),self.out/'custom-bench')
        finally:
            if old is None:os.environ.pop('CINEBENCH_OUT_DIR',None)
            else:os.environ['CINEBENCH_OUT_DIR']=old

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
