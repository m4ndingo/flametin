"""Offline tests: synthetic measurements and a local bare Git repository. No GitHub writes."""
import copy
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
import cinebench_sync as sync

CASE='extended-local-spot-center'
CANARY='PRIVATE_EXAMPLE_DEVICE_SECRET_1234'

def sha(b):return hashlib.sha256(b).hexdigest()
def dump(p,v):p.write_text(json.dumps(v,allow_nan=False)+'\n',encoding='utf-8')
def png(uniform=False):
    im=Image.new('RGB',(160,90),'black')
    if not uniform:im.putpixel((1,1),(255,100,10))
    b=io.BytesIO();im.save(b,format='PNG');return b.getvalue()
def git(cwd,*args):
    env={k:v for k,v in os.environ.items() if not k.startswith('GIT_')};env.update(GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL=os.devnull,GIT_TERMINAL_PROMPT='0')
    return subprocess.check_output(['git','-c','core.hooksPath='+os.devnull,*args],cwd=cwd,env=env).decode().strip()

def fixture(folder,source=None,files=None,pre=False,software=False):
    folder.mkdir();source=source or dict(commit='a'*40,srcTree='b'*40,examplesTree='c'*40,benchmarkScriptSha256='d'*64,referenceEngine=False)
    files=files or {p:dict(sha256='e'*64,bytes=100) for p in sync.HTTP_FILES}
    manifest={'args':{'preflight':pre,'suite':'core','width':160,'height':90,'size':'160x90','spp':4,'reference':8,'warmup':1,'repeat':2,'motion':0,'only':[CASE],'out':str(folder)+CANARY},'commit':source['commit'],'trees':{'src':source['srcTree'],'examples':source['examplesTree']},'referenceEngine':source['referenceEngine'],'scriptSHA256':source['benchmarkScriptSha256'],'trackedChanges':'','gpuCertified':False,'host':CANARY,'browser':CANARY,'validated':54,'files':[dict(path=k,**v,url=CANARY) for k,v in files.items()], 'cases':[dict(key=CASE,id=CASE,mod='extended-lighting-regression.js',t=2,triangles=744,lights=1,finite=False,gaussian=False,ext=True,camera=CANARY)]}
    dump(folder/'manifest.json',manifest);dump(folder/'errors.json',[])
    if pre:return manifest,[]
    (folder/'diagnostico.md').write_text(CANARY,encoding='utf-8')
    data=png();rows=[]
    for b in 'PR':
        adapter=dict(vendor='NVIDIA',description=('llvmpipe' if software else 'GeForce')+' '+CANARY,isFallbackAdapter=software)
        for phase,i in [('warm',0),('run',0),('run',1)]+([('ref',0)] if b=='R' else []):
            name=f'{CASE}_{b}_{phase}{i}.png' if phase!='warm' else None
            if name:(folder/name).write_bytes(data)
            row=dict(key=CASE,b=b,phase=phase,i=i,t=2,width=160,height=90,spp=(8 if phase=='ref' else 4) if b=='R' else None,
                     adapter=adapter,kind='software' if software else 'hardware_probable',backend='WebGL2' if b=='P' else 'WebGPU compute path tracing',
                     initMs=5,importMs=1,frameMs=2,prepMs=3,renderMs=10,frameWallMs=16,captureMs=4,hostMs=25,diskMs=None if phase=='warm' else 2,sceneBytes=1024,meshBytes=2048,
                     path=name,pngBytes=len(data),sha256=sha(data),userAgent=CANARY,detail={'device':CANARY,'extendedLighting':True,'extendedLightingLocalShadows':b=='R'})
            if b=='R':
                row['detail'].update(traversal='threaded-compat',traversalDetail='directional-xz-ropes',mobileMode='balanced',geometryReused=False,triangleCount=744,pointLightCount=1,lightingUniformBytes=816)
                row.update(verifyMs=1,presentMs=1,traceMs=8,filterMs=2,verification={'status':'ok','maskStatus':'match','pixelCount':144,'hitPixels':20,'expectedHitPixels':20,'maskMatches':144,'missingHitPixels':0,'unexpectedHitPixels':0,'hitFraction':20/144,'expectedHitFraction':20/144,'traversal':'threaded-compat','readback':'compact','reason':CANARY})
            rows.append(row)
    metric=dict(maeRGB=0,p95AbsRGB=0,maxAbsRGB=0,changedFraction=0,deltaLuma=0,roiDeltaLuma=0,private=CANARY)
    dump(folder/'visual.json',{'repeat':{CASE+'_P':[metric],CASE+'_R':[metric]},'P_to_R':{CASE:metric},'noise':{CASE:metric},'units':CANARY})
    raw(folder,rows)
    return manifest,rows

def raw(folder,rows):
    (folder/'raw.jsonl').write_text(''.join(json.dumps(r)+'\n' for r in rows),encoding='utf-8')

class SummaryTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.run=self.root/'run';self.m,self.rows=fixture(self.run)
    def summary(self):return sync.build_summary(self.run)
    def test_direct_build_summary_refuses_run_under_checkout_or_symlink(self):
        # Only synthetic fixtures; no real user raw data. Rejection must occur
        # before any attempt to parse/read internal files.
        with tempfile.TemporaryDirectory(dir=ROOT) as temp:
            inside=Path(temp)/'synthetic_run';fixture(inside)
            with self.assertRaisesRegex(sync.SyncError,'fuera del repositorio'):
                sync.build_summary(inside)
        alias=self.root/'external_alias'
        try:alias.symlink_to(self.run,target_is_directory=True)
        except OSError:self.skipTest('Host cannot create test symlink')
        with self.assertRaisesRegex(sync.SyncError,'fuera del repositorio'):
            sync.build_summary(alias)

    def test_direct_sync_wrong_checkout_cwd_fails_before_read_or_write(self):
        other=self.root/'another-checkout'/'cineforge';(other/'src').mkdir(parents=True)
        (other/'src'/'webgpu-renderer.js').write_text('// synthetic',encoding='utf8')
        for flags in (['--sync-existing',str(self.run)],['--preflight','--out',str(other/'raw-result')]):
            p=subprocess.run([sys.executable,str(ROOT/'scripts/cinebench_sync.py'),'--sync-gh','--sync-dry-run',*flags],
                             cwd=other,capture_output=True,text=True,timeout=30)
            self.assertEqual(p.returncode,2)
            self.assertIn('misma carpeta',p.stderr)
            self.assertFalse((other/'raw-result').exists())

    def test_numeric_only_and_deterministic(self):
        s,f=self.summary();b=sync.validate_public_summary(s,f)
        self.assertEqual(s['status'],'complete');self.assertEqual(s['coverage'],dict(expectedSeries=2,observedSeries=2,completeSeries=2,errors=0,visualSeries=2))
        self.assertEqual(len(s['comparisons']),2);self.assertEqual(s['series'][1]['metrics']['renderMs'],{'p50':10,'p95':10,'max':10});self.assertFalse(s['gpuCertified'])
        self.assertNotIn(CANARY.encode(),b);self.assertNotIn(str(self.root).encode(),b);self.assertNotIn(b'pngBytes',b);self.assertEqual(b,sync.canonical(self.summary()[0]))
    def test_local_startup_diagnostics_do_not_change_public_projection(self):
        # New local-only startup/timeout diagnostics must not leak category
        # strings, detailed timings or paths into the exact v1 projection.
        original=self.summary()[0]
        rows=copy.deepcopy(self.rows)
        for row in rows:
            row.update(startupTimings={'adapterMs':123.4,'tracePipelineMs':17.2,CANARY:987.6},
                       browserStage=CANARY,benchmarkPhase=CANARY)
            row['detail']['startupTimings']={'traceInfoMs':321.0,CANARY:1.0}
        raw(self.run,rows)
        self.m['startupDiagnostics']={'phase':CANARY,'path':str(self.root)}
        dump(self.run/'manifest.json',self.m)
        current,files=self.summary()
        self.assertEqual(sync.validate_public_summary(current,files),sync.canonical(original))
        self.assertNotIn(CANARY.encode(),sync.canonical(current))
        errors=[dict(key=CASE,b='R',reason=CANARY,phase=CANARY,category=CANARY,browserStage=CANARY,elapsedMs=1234)]
        dump(self.run/'errors.json',errors)
        partial,files=self.summary()
        self.assertEqual(partial['coverage']['errors'],1)
        self.assertNotIn(CANARY.encode(),sync.validate_public_summary(partial,files))

    def test_optional_local_startup_receipts_never_projected(self):
        expected,_=self.summary()
        rows=copy.deepcopy(self.rows)
        for row in rows:
            if row['b']=='R':
                row['startupTimings']={'adapterMs':2,'tracePipelineMs':17,'private':CANARY}
                row['detail']['startupTimings']={'adapterMs':2,'tracePipelineMs':17,'private':CANARY}
        raw(self.run,rows)
        actual,for_validation=self.summary()
        self.assertEqual(actual,expected)
        projected=sync.validate_public_summary(actual,for_validation)
        self.assertNotIn(b'startupTimings',projected)
        self.assertNotIn(CANARY.encode(),projected)

    def test_actual_r_mask_counts(self):
        for bad in (dict(maskMatches=0),dict(hitPixels=150),dict(expectedHitPixels=0),dict(missingHitPixels=1),dict(readback='sparse')):
            with self.subTest(bad=bad):
                rows=copy.deepcopy(self.rows);next(r for r in rows if r['b']=='R')['verification'].update(bad);raw(self.run,rows)
                with self.assertRaises(sync.SyncError):self.summary()
    def test_duplicate_truncated_and_selection(self):
        raw(self.run,self.rows+[self.rows[0]])
        with self.assertRaises(sync.SyncError):self.summary()
        raw(self.run,self.rows);p=self.run/'raw.jsonl';p.write_bytes(p.read_bytes()[:-1])
        with self.assertRaises(sync.SyncError):self.summary()
        raw(self.run,self.rows);self.m['args']['only']=[CANARY];dump(self.run/'manifest.json',self.m)
        with self.assertRaises(sync.SyncError):self.summary()
    def test_route_detail_mismatch(self):
        rows=copy.deepcopy(self.rows);next(r for r in rows if r['b']=='R')['detail']['triangleCount']=1;raw(self.run,rows)
        with self.assertRaises(sync.SyncError):self.summary()
    def test_bad_path_hash_and_uniform(self):
        for change in (dict(path='../secret.png'),dict(sha256='f'*64),dict(pngBytes=1)):
            with self.subTest(change=change):
                rows=copy.deepcopy(self.rows);r=next(r for r in rows if r['phase']=='run');r.update(change);raw(self.run,rows)
                with self.assertRaises(sync.SyncError):self.summary()
        rows=copy.deepcopy(self.rows);r=next(r for r in rows if r['b']=='R' and r['phase']=='run');data=png(True);(self.run/r['path']).write_bytes(data);r.update(sha256=sha(data),pngBytes=len(data));raw(self.run,rows)
        s,f=self.summary();self.assertEqual(s['status'],'partial');self.assertEqual([x['backend'] for x in s['series']],['P']);sync.validate_public_summary(s,f)
    def test_symlink_and_incomplete(self):
        r=next(r for r in self.rows if r['phase']=='run');p=self.run/r['path'];data=p.read_bytes();p.unlink();target=self.root/'outside.png';target.write_bytes(data)
        try:p.symlink_to(target)
        except OSError:p.write_bytes(data)  # Windows without symlink privileges.
        else:
            with self.assertRaises(sync.SyncError):self.summary()
            p.unlink();p.write_bytes(data)
        raw(self.run,[r for r in self.rows if r['phase']=='warm'])
        with self.assertRaises(sync.SyncError):self.summary()
    def test_partial_diagnostic_no_raw_error(self):
        raw(self.run,[x for x in self.rows if x['b']=='P']);dump(self.run/'errors.json',[dict(key=CASE,b='R',reason=CANARY)])
        s,f=self.summary();self.assertEqual(s['status'],'partial');self.assertEqual(s['coverage']['errors'],1);self.assertNotIn(CANARY.encode(),sync.validate_public_summary(s,f))
        other=self.root/'software';fixture(other,software=True);s,f=sync.build_summary(other);self.assertEqual(s['status'],'diagnostic');self.assertTrue(all(x['vendor']=='unknown' for x in s['series']));sync.validate_public_summary(s,f)
    def test_preflight_is_never_public(self):
        other=self.root/'pre';fixture(other,pre=True)
        with self.assertRaises(sync.SyncError):sync.build_summary(other)
        s,f=sync.build_summary(other,allow_preflight=True);self.assertEqual(s['status'],'preflight_only')
        with self.assertRaises(sync.SyncError):sync.publish(s,f,cmd=None)
    def test_publish_boundary_rejects_all_extra_data(self):
        s,f=self.summary()
        def fail(*a,**k):self.fail('No remote action allowed')
        for edit in (lambda x:x.update(private=CANARY),lambda x:x.update(status='complete '+CANARY),lambda x:x['series'][0].update(vendor=CANARY),lambda x:x['series'][0]['metrics'].update(secret={'p50':1,'p95':1,'max':1}),lambda x:x['source'].update(path=CANARY),lambda x:x['series'][0].update(case=CANARY),lambda x:x['coverage'].update(errors=True)):
            t=copy.deepcopy(s);edit(t)
            with patch.object(sync,'Commands',side_effect=fail),self.assertRaises(sync.SyncError):sync.publish(t,f)
    def test_missing_diagnosis_and_dirty(self):
        (self.run/'diagnostico.md').unlink()
        with self.assertRaises(sync.SyncError):self.summary()
        (self.run/'diagnostico.md').write_text('done');self.m['trackedChanges']='src/x';dump(self.run/'manifest.json',self.m)
        with self.assertRaises(sync.SyncError):self.summary()

class FakeGH(sync.Commands):
    """All Git requests target a local bare repository. GH responses are local fakes."""
    def __init__(self,bare):super().__init__();self.bare=bare;self.prs={};self.calls=[];self.fail_create=False;self.fail_auth=False
    def gh(self,cwd,*args,ok=True):
        self.calls.append(args)
        if args[:2]==('auth','status'):
            if self.fail_auth:raise sync.SyncError('Auth failed in mock.')
            return subprocess.CompletedProcess(args,0,b'',b'')
        self.assert_repo(args);branch=args[args.index('--head')+1]
        if args[:2]==('pr','list'):
            return subprocess.CompletedProcess(args,0,json.dumps([self.prs[branch]] if branch in self.prs else []).encode(),b'')
        if args[:2]==('pr','create'):
            if self.fail_create:return subprocess.CompletedProcess(args,1,b'',b'fake failure')
            assert '--draft' in args and args[args.index('--title')+1].startswith(sync.TITLE)
            head=git(self.bare,'rev-parse','refs/heads/'+branch);n=len(self.prs)+1
            git(self.bare,'update-ref',f'refs/pull/{n}/head',head)
            url=f'https://github.com/{sync.REPO}/pull/{n}'
            self.prs[branch]={'number':n,'state':'OPEN','isDraft':True,'url':url,'headRefName':branch,'headRepositoryOwner':{'login':'m4ndingo'},'headRepository':{'name':'flametin'},'isCrossRepository':False,'baseRefName':sync.BASE,'headRefOid':head}
            assert CANARY not in repr(args)
            return subprocess.CompletedProcess(args,0,(url+'\n').encode(),b'')
        raise AssertionError('Unexpected mocked GH command')
    def assert_repo(self,args):
        assert args[args.index('--repo')+1]=='github.com/'+sync.REPO and args[args.index('--base')+1]==sync.BASE

class TransportTests(unittest.TestCase):
    def setUp(self):
        t=tempfile.TemporaryDirectory();self.addCleanup(t.cleanup);self.root=Path(t.name);self.bare=self.root/'bare';self.work=self.root/'work';self.bare.mkdir();self.work.mkdir()
        git(self.bare,'init','--bare');git(self.work,'init');git(self.work,'checkout','-b',sync.BASE)
        files={}
        for name in sync.HTTP_FILES|{'scripts/cinebench.py'}:
            p=self.work/'cineforge'/name;p.parent.mkdir(parents=True,exist_ok=True);data=('public fixture '+name+'\n').encode();p.write_bytes(data)
            if name in sync.HTTP_FILES:files[name]={'sha256':sha(data),'bytes':len(data)}
        git(self.work,'add','.');git(self.work,'-c','user.name=LocalTest','-c','user.email=test@example.invalid','commit','-m','test base');git(self.work,'push',str(self.bare),sync.BASE)
        source={'commit':git(self.work,'rev-parse','HEAD'),'srcTree':git(self.work,'rev-parse','HEAD:cineforge/src'),'examplesTree':git(self.work,'rev-parse','HEAD:cineforge/examples'),'benchmarkScriptSha256':sha((self.work/'cineforge/scripts/cinebench.py').read_bytes()),'referenceEngine':False}
        self.run=self.root/'run';fixture(self.run,source,files);self.summary,self.files=sync.build_summary(self.run);self.cmd=FakeGH(self.bare)
        self.remote=patch.object(sync,'REMOTE',str(self.bare));self.remote.start();self.addCleanup(self.remote.stop)
    def branch(self):
        data=sync.canonical(self.summary);c=self.summary['source']['commit'];return sync.PREFIX+c[:12]+'-'+sha(data), sync.RESULT_ROOT+'/'+c+'/'+sha(data)+'.json',data
    def test_create_and_idempotent_exact(self):
        url=sync.publish(self.summary,self.files,self.cmd);self.assertEqual(url,sync.publish(self.summary,self.files,self.cmd));self.assertEqual(len(self.cmd.prs),1)
        branch,path,data=self.branch();head=git(self.bare,'rev-parse','refs/heads/'+branch)
        self.assertEqual(git(self.bare,'show',head+':'+path),data.decode().strip());self.assertNotIn(CANARY,data.decode());self.assertEqual(git(self.bare,'diff-tree','--no-commit-id','--name-status','-r',head+'^',head),'A\t'+path)
        self.assertEqual(git(self.work,'status','--porcelain'),'');self.assertEqual(git(self.bare,'rev-parse',sync.BASE),self.summary['source']['commit'])
        self.assertFalse(any('merge' in a for a in self.cmd.calls))
    def test_interrupted_create_retry(self):
        self.cmd.fail_create=True
        with self.assertRaises(sync.SyncError):sync.publish(self.summary,self.files,self.cmd)
        branch,_,_=self.branch();head=git(self.bare,'rev-parse','refs/heads/'+branch);self.assertEqual(len(self.cmd.prs),0)
        self.cmd.fail_create=False;sync.publish(self.summary,self.files,self.cmd);self.assertEqual(git(self.bare,'rev-parse','refs/heads/'+branch),head);self.assertEqual(len(self.cmd.prs),1)
    def test_existing_unrelated_ref_and_auth_fail(self):
        branch,_,_=self.branch();git(self.bare,'update-ref','refs/heads/'+branch,self.summary['source']['commit'])
        with self.assertRaises(sync.SyncError):sync.publish(self.summary,self.files,self.cmd)
        self.assertEqual(len(self.cmd.prs),0);self.assertEqual(git(self.bare,'rev-parse','refs/heads/'+branch),self.summary['source']['commit'])
        self.cmd.fail_auth=True
        with self.assertRaises(sync.SyncError):sync.publish(self.summary,self.files,self.cmd)
    def test_source_not_on_release_no_push(self):
        s=copy.deepcopy(self.summary);s['source']['commit']='f'*40
        with self.assertRaises(sync.SyncError):sync.publish(s,self.files,self.cmd)
        self.assertEqual(len(self.cmd.prs),0);self.assertEqual(git(self.bare,'for-each-ref','--format=%(refname)','refs/heads/cinebench/results/'),'')

    def test_crlf_noncanonical_blobs_exact_only(self):
        fixtures=(b'First\r\nSecond\n',b'Fi\r st\nSecond\n',b'\xef\xbb\xbfFirst\nSecond\n',
                  b'First\xff\nSecond\n',b'First\x01\nSecond\n',b'First\0\nSecond\n',b'First\x7f\nSecond\n',b'First\xc2\x85\nSecond\n',b'First\xef\xbb\xbf\nSecond\n')
        for blob in fixtures:
            alt=blob.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')
            self.assertNotEqual(blob,alt)
            self.assertTrue(sync.blob_matches(blob,sha(blob),len(blob)))
            self.assertFalse(sync.blob_matches(blob,sha(alt),len(alt)))
            self.assertFalse(sync.blob_matches(blob,sha(alt)))
        ordinary='Texto: película\n'.encode('utf-8')
        alt=ordinary.replace(b'\n',b'\r\n')
        self.assertTrue(sync.blob_matches(ordinary,sha(alt),len(alt)))
        self.assertFalse(sync.blob_matches(ordinary,sha(alt),len(alt)+1))

    def test_windows_crlf_checkout_provenance_accepted_and_tamper_rejected(self):
        crlf_files={}
        for name in sync.HTTP_FILES:
            lf=('public fixture '+name+'\n').encode()
            crlf=lf.replace(b'\n',b'\r\n')
            crlf_files[name]={'sha256':sha(crlf),'bytes':len(crlf)}
        runner_crlf=('public fixture scripts/cinebench.py\n').encode().replace(b'\n',b'\r\n')
        source=dict(self.summary['source'],benchmarkScriptSha256=sha(runner_crlf))
        crlf_run=self.root/'run_crlf';fixture(crlf_run,source,crlf_files)
        s,f=sync.build_summary(crlf_run)
        url=sync.publish(s,f,self.cmd)
        self.assertTrue(url.startswith(f'https://github.com/{sync.REPO}/pull/'))
        # Even a single extra byte on top of CRLF must still fail provenance verification.
        tampered=copy.deepcopy(f);first=next(iter(tampered))
        tampered[first]['bytes']+=1
        with self.assertRaises(sync.SyncError):sync.publish(s,tampered,self.cmd)

if __name__=='__main__':unittest.main()
