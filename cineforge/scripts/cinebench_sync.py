#!/usr/bin/env python3
"""Explicit, one-result CineBench draft PR. Never publishes raw local artifacts."""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import re
import stat
import subprocess
import sys
import tempfile
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from cinebench import BASE_TREES, CORE, SMOKE, default_benchmarks_root, validated_benchmarks_path, detect, stats, require_benchmarks_checkout

REPO = 'm4ndingo/flametin'
REMOTE = 'https://github.com/m4ndingo/flametin.git'
BASE = 'release/cineforge-0.5.82-local'
PREFIX = 'cinebench/results/'
RESULT_ROOT = 'cineforge/benchmarks/results'
TITLE = 'CineBench result:'
MAX_RAW = 64 * 1024 * 1024
MAX_JSON = 32 * 1024 * 1024
MAX_SUMMARY = 1_000_000
MAX_PNG = 16 * 1024 * 1024
HEX40 = re.compile(r'[0-9a-f]{40}\Z')
HEX64 = re.compile(r'[0-9a-f]{64}\Z')
PR_URL = re.compile(r'https://github\.com/m4ndingo/flametin/pull/[1-9][0-9]*\Z')
KIND = {'hardware_probable', 'software', 'indeterminado'}
# Only this fixed authored benchmark corpus may appear in a public result.
E = ['extended-local-' + x for x in 'legacy8 9-off 9-on 16-off 16-on spot-dark spot-center spot-outside spot-penumbra spot-blocked'.split()]
G = ['c64-lb-' + n + '-' + p for n in 'legacy8 9-dark 9-lit 16-dark 16-lit spot-dark spot-center spot-outside spot-penumbra spot-blocked'.split()
     for p in ['off', 'gaussian'] + (['zero'] if n in ('legacy8', 'spot-center') else []) + (['underflow'] if n == 'spot-center' else [])]
V = ['c65-fog-' + n + '-' + p for n in 'spot-open spot-near-blocker spot-beyond-emitter spot-away spot-off combined multi'.split() for p in ('off','on')]
V += ['c65-fog-' + n + '-on-' + p for n in ('combined','multi') for p in ('zero','default','diagnostic')]
V += ['c65-fog-combined-disabled']
PUBLIC_CASES = {**{k:'extended-lighting-regression.js' for k in E}, **{k:'c64-light-bloom-combined.js' for k in G}, **{k:'c65-finite-dry-chart.js' for k in V}}
assert len(PUBLIC_CASES) == 54
HTTP_FILES = {'package.json','src/renderer.js','src/webgpu-renderer.js','src/finite-dry-route.js','src/extended-lighting.js','src/bloom-gaussian.js',*('examples/'+m for m in set(PUBLIC_CASES.values()))}
TIME_FIELDS = ('frameMs','prepMs','buildMs','uploadAndBuildMs','renderMs','traceMs','filterMs','tracePerSppMs','verifyMs','presentMs','frameWallMs','captureMs','hostMs','diskMs','cpuSubmitMs')
MEM_FIELDS = {'sceneBytes':'sceneMiB','frameStorageBytes':'frameStorageMiB','meshUploadBytes':'meshUploadMiB','meshBytes':'meshMiB','jsHeapBytes':'jsHeapMiB'}
VISUAL_FIELDS = {'maeRGB':(0,255),'p95AbsRGB':(0,255),'maxAbsRGB':(0,255),'changedFraction':(0,1),'deltaLuma':(-255,255),'roiDeltaLuma':(-255,255)}

class SyncError(Exception):
    """Fixed safe messages only; never interpolate untrusted input or command output."""

def need(ok, message='Datos CineBench inválidos; no se ha sincronizado nada.'):
    if not ok:
        raise SyncError(message)

def is_plain_dir(path):
    try:
        s = path.lstat()
        return stat.S_ISDIR(s.st_mode) and not getattr(s,'st_file_attributes',0) & 0x400
    except OSError:
        return False

def read_regular(path, cap):
    """Bound input; refuse links, devices and changes during the read."""
    try:
        before=path.lstat()
        need(stat.S_ISREG(before.st_mode) and not getattr(before,'st_file_attributes',0)&0x400 and before.st_size<=cap,
             'Archivo CineBench no regular o demasiado grande.')
        fd=os.open(path, os.O_RDONLY | getattr(os,'O_BINARY',0) | getattr(os,'O_NOFOLLOW',0) | getattr(os,'O_NONBLOCK',0))
        with os.fdopen(fd,'rb') as f:
            current=os.fstat(f.fileno())
            need(stat.S_ISREG(current.st_mode) and (current.st_dev,current.st_ino)==(before.st_dev,before.st_ino) and current.st_size<=cap)
            data=f.read(cap+1)
            after=os.fstat(f.fileno())
        final=path.lstat()
        need(len(data)<=cap and len(data)==current.st_size and current.st_size==after.st_size==final.st_size and current.st_mtime_ns==after.st_mtime_ns==final.st_mtime_ns and (current.st_dev,current.st_ino)==(final.st_dev,final.st_ino),
             'El resultado CineBench cambió durante la lectura.')
        return data
    except OSError:
        raise SyncError('Falta un archivo CineBench regular o no se puede leer.') from None

def read_optional(path,cap):
    try: path.lstat()
    except FileNotFoundError: return None
    except OSError: raise SyncError('No se puede comprobar el resultado CineBench.') from None
    return read_regular(path,cap)

def unique_pairs(pairs):
    d={}
    for k,v in pairs:
        need(k not in d,'JSON CineBench con claves duplicadas.')
        d[k]=v
    return d

def bad_constant(_): raise SyncError('JSON CineBench con número no finito.')

def parse_json(data):
    try: return json.loads(data,object_pairs_hook=unique_pairs,parse_constant=bad_constant)
    except (ValueError,TypeError,UnicodeError,RecursionError):
        raise SyncError('JSON CineBench inválido o incompleto.') from None

def obj(v):
    need(type(v) is dict); return v

def seq(v,limit):
    need(type(v) is list and len(v)<=limit); return v

def enum(v,values):
    need(type(v) is str and v in values); return v

def boolean(v):
    need(type(v) is bool); return v

def integer(v,lo,hi):
    need(type(v) is int and lo<=v<=hi); return v

def number(v,lo,hi):
    need(type(v) in (int,float) and lo<=v<=hi and math.isfinite(v)); return float(v)

def hex_value(v,pattern):
    need(type(v) is str and pattern.fullmatch(v) is not None, 'Identidad de código CineBench no válida.')
    return v

def canonical(data):
    b=(json.dumps(data,sort_keys=True,ensure_ascii=True,allow_nan=False,separators=(',',':'))+'\n').encode('ascii')
    need(len(b)<=MAX_SUMMARY,'Resumen demasiado grande; usa menos poses o repeticiones.')
    return b

def quantiles(values):
    return {k:round(v,3) for k,v in stats(values).items()}

def vendor_class(adapter,kind):
    if kind!='hardware_probable': return 'unknown'
    # Never serialize or hash an adapter string. A fixed vendor category is
    # the only identity hint and is not sufficient for cross-run GPU equality.
    s=' '.join(str(adapter.get(k,'')) for k in ('vendor','description')).lower()
    patterns={'nvidia':r'\bnvidia\b|\bgeforce\b|\bquadro\b', 'amd':r'\bamd\b|\bradeon\b|\bati\b', 'intel':r'\bintel\b', 'apple':r'\bapple\b', 'qualcomm':r'\bqualcomm\b|\badreno\b', 'arm':r'\barm\b|\bmali\b'}
    matches=[k for k,p in patterns.items() if re.search(p,s)]
    return matches[0] if len(matches)==1 else 'unknown'

def validate_manifest(m):
    m=obj(m); a=obj(m.get('args')); width=integer(a.get('width'),160,1920); height=integer(a.get('height'),90,1080)
    need(width*9==height*16 and a.get('size')==f'{width}x{height}')
    spp=integer(a.get('spp'),1,4096); ref=integer(a.get('reference'),0,4096); need(ref==0 or ref>spp)
    cfg={'suite':enum(a.get('suite'),{'smoke','core','full'}),'width':width,'height':height,'spp':spp,'referenceSpp':ref,
         'repeat':integer(a.get('repeat'),2,100),'warmup':integer(a.get('warmup'),1,50),'motion':integer(a.get('motion'),0,233)}
    pre=boolean(a.get('preflight')); need(m.get('gpuCertified') is False and m.get('trackedChanges')=='',
        'El código medido no está acreditado como checkout limpio; no se sincroniza.')
    t=obj(m.get('trees'));need(set(t)=={'src','examples'})
    source={'commit':hex_value(m.get('commit'),HEX40),'srcTree':hex_value(t['src'],HEX40),'examplesTree':hex_value(t['examples'],HEX40),
            'benchmarkScriptSha256':hex_value(m.get('scriptSHA256'),HEX64),'referenceEngine':boolean(m.get('referenceEngine'))}
    need(source['referenceEngine']==(t==BASE_TREES))
    files={}
    expected=HTTP_FILES|({'examples/films.js'} if cfg['motion'] else set())
    for f in seq(m.get('files'),20):
        f=obj(f);path=enum(f.get('path'),expected);need(path not in files)
        files[path]={'sha256':hex_value(f.get('sha256'),HEX64),'bytes':integer(f.get('bytes'),1,2*1024*1024)}
    need(set(files)==expected,'El manifiesto no acredita los archivos HTTP esperados.')
    need(m.get('validated')==54+cfg['motion'] and type(m.get('validated')) is int)
    cases={}
    for c in seq(m.get('cases'),287):
        c=obj(c);key=c.get('key');need(type(key) is str and key not in cases)
        if key in PUBLIC_CASES:
            need(c.get('id')==key and c.get('mod')==PUBLIC_CASES[key]);t_expected=2.0
        else:
            match=re.fullmatch(r'transfer-(0|[1-9][0-9]{0,2})',key)
            need(match is not None and int(match.group(1))<cfg['motion'] and c.get('id')=='transfer' and c.get('mod')=='films.js')
            t_expected=.3+int(match.group(1))/25
        pose=number(c.get('t'),0,100);need(abs(pose-t_expected)<1e-10)
        cases[key]={'time':round(t_expected,8),'triangles':integer(c.get('triangles'),1,1_000_000),
                    'lights':integer(c.get('lights'),0,16),'finite':boolean(c.get('finite')),'gaussian':boolean(c.get('gaussian')),'extended':boolean(c.get('ext'))}
    selected=a.get('only')
    if selected is None:
        wanted=set(SMOKE if cfg['suite']=='smoke' else CORE if cfg['suite']=='core' else PUBLIC_CASES)
        transfer=bool(cfg['motion'])
    else:
        allowed=set(PUBLIC_CASES)|({'transfer'} if cfg['motion'] else set())
        wanted={enum(k,allowed) for k in seq(selected,55)};need(len(wanted)==len(selected)>0)
        transfer='transfer' in wanted;wanted.discard('transfer')
    if transfer:wanted.update(f'transfer-{i}' for i in range(cfg['motion']))
    need(cases and set(cases)==wanted,'La selección de poses no corresponde al manifiesto CineBench.')
    return source,cfg,pre,cases,files

def route_detail(r,c,b):
    d=obj(r.get('detail'))
    def flag(name):
        x=d.get(name,False);need(type(x) is bool);return x
    def tagged(name):
        x=d.get(name);need(x is None or type(x) is dict);return x is not None
    if b=='P':
        need(flag('extendedLighting')==c['extended'] and not flag('extendedLightingLocalShadows'))
        if c['finite']:need(d.get('finiteVolumePreview')=='unavailable')
    else:
        need(d.get('traversal')=='threaded-compat' and d.get('traversalDetail')=='directional-xz-ropes' and d.get('mobileMode')=='balanced')
        need(flag('extendedLighting')==c['extended'] and tagged('finiteVolume')==c['finite'] and tagged('gaussianBloom')==c['gaussian'] and d.get('geometryReused') is False)
        need(integer(d.get('triangleCount'),1,1_000_000)==c['triangles'] and integer(d.get('pointLightCount'),0,16)==c['lights'])
        if c['extended']:need(flag('extendedLightingLocalShadows') and integer(d.get('lightingUniformBytes'),816,816)==816)

def check_png(directory,r,key,b,phase,i,cfg):
    size=integer(r.get('pngBytes'),1,MAX_PNG);digest=hex_value(r.get('sha256'),HEX64)
    if phase=='warm':need(r.get('path') is None);return True
    name=f'{key}_{b}_{phase}{i}.png';need(r.get('path')==name,'Ruta de captura CineBench no válida.')
    data=read_regular(directory/name,MAX_PNG)
    need(len(data)==size and hashlib.sha256(data).hexdigest()==digest,'Captura local CineBench no coincide con su recibo.')
    try:
        from PIL import Image
        from io import BytesIO
    except ImportError:raise SyncError('Falta Pillow del entorno CineBench; usa el mismo entorno del banco para sincronizar las capturas verificadas.') from None
    try:
        with Image.open(BytesIO(data)) as im:
            need(im.format=='PNG' and im.size==(cfg['width'],cfg['height']),'Captura local no es el PNG esperado.')
            im.load();return any(lo!=hi for lo,hi in im.convert('RGB').getextrema())
    except (OSError,ValueError,Image.DecompressionBombError):raise SyncError('Captura local CineBench ilegible.') from None

def read_raw(data,cases,cfg,directory):
    groups={}; max_rows=len(cases)*2*(cfg['repeat']+cfg['warmup']+1)
    lines=data.splitlines() if data is not None else []
    need(data is None or (data.endswith(b'\n') and len(lines)<=max_rows),'CineBench truncado o con demasiadas medidas.')
    for line in lines:
        need(0<len(line)<=1024*1024);r=obj(parse_json(line));key=enum(r.get('key'),cases);b=enum(r.get('b'),{'P','R'});phase=enum(r.get('phase'),{'warm','run','ref'})
        count=cfg['repeat'] if phase=='run' else cfg['warmup'] if phase=='warm' else 1
        need(phase!='ref' or (b=='R' and cfg['referenceSpp']>0));i=integer(r.get('i'),0,count-1)
        need(integer(r.get('width'),160,1920)==cfg['width'] and integer(r.get('height'),90,1080)==cfg['height'])
        need(abs(number(r.get('t'),0,100)-cases[key]['time'])<1e-10)
        expected_spp=(cfg['referenceSpp'] if phase=='ref' else cfg['spp']) if b=='R' else None
        need(r.get('spp') is None if expected_spp is None else integer(r.get('spp'),1,4096)==expected_spp)
        need(r.get('backend')==('WebGL2' if b=='P' else 'WebGPU compute path tracing'));route_detail(r,cases[key],b)
        adapter=obj(r.get('adapter'));need(len(adapter)<=32 and all(type(v) in (str,int,float,bool,type(None)) for v in adapter.values()))
        adapter_key=json.dumps(adapter,sort_keys=True,ensure_ascii=True,allow_nan=False);need(len(adapter_key)<=16384)
        kind=enum(r.get('kind'),KIND);need(kind==detect(adapter,b),'Clase de adaptador CineBench incoherente.')
        if b=='R':
            ver=obj(r.get('verification'));need(ver.get('status')=='ok' and ver.get('maskStatus')=='match','Verificación R CineBench incompleta.')
            count=integer(ver.get('pixelCount'),144,144);hits=integer(ver.get('hitPixels'),1,count)
            need(integer(ver.get('expectedHitPixels'),1,count)==hits and integer(ver.get('maskMatches'),count,count)==count and integer(ver.get('missingHitPixels'),0,0)==0 and integer(ver.get('unexpectedHitPixels'),0,0)==0,'Máscara R CineBench incoherente.')
            need(ver.get('traversal')=='threaded-compat' and ver.get('readback')=='compact' and abs(number(ver.get('hitFraction'),0,1)-hits/count)<1e-10 and abs(number(ver.get('expectedHitFraction'),0,1)-hits/count)<1e-10)
        good_png=check_png(directory,r,key,b,phase,i,cfg)
        g=groups.setdefault((key,b),{'adapter':adapter_key,'kind':kind,'vendor':vendor_class(adapter,kind),'rows':{},'uniform':False,'initMs':number(r.get('initMs'),0,100_000_000),'importMs':number(r.get('importMs'),0,100_000_000)})
        need(g['adapter']==adapter_key and g['kind']==kind and (phase,i) not in g['rows'],'Adaptador modificado o repetición duplicada.')
        g['uniform']|=not good_png
        metrics={}
        required=('frameMs','prepMs','renderMs','frameWallMs','captureMs','hostMs')+ (('verifyMs','presentMs') if b=='R' else ()) + (('diskMs',) if phase!='warm' else ())
        for f in TIME_FIELDS:
            v=r.get(f)
            if v is not None: metrics[f]=number(v,0,100_000_000)
            elif f in required: raise SyncError('Medición CineBench incompleta.')
        for f,name in MEM_FIELDS.items():
            v=r.get(f)
            if v is not None: metrics[name]=integer(v,0,1<<40)/2**20
        g['rows'][phase,i]=metrics
    return groups

def visual_metrics(v):
    v=obj(v);return {k:round(number(v.get(k),lo,hi),4) for k,(lo,hi) in VISUAL_FIELDS.items()}

def build_summary(run_dir, allow_preflight=False):
    """Return (safe summary, private in-memory public-code checks). No network."""
    try:directory=validated_benchmarks_path(run_dir)
    except ValueError as e:raise SyncError(str(e)) from None
    need(is_plain_dir(directory),'La carpeta debe ser un resultado local regular, no un enlace.')
    m=parse_json(read_regular(directory/'manifest.json',2*1024*1024));source,cfg,pre,cases,files=validate_manifest(m)
    errors=seq(parse_json(read_regular(directory/'errors.json',8*1024*1024)),2000)
    if pre:
        need(allow_preflight,'Un preflight CPU no es un resultado de GPU; no se crea PR.')
        need(not errors and read_optional(directory/'raw.jsonl',MAX_RAW) is None)
        summary={'schemaVersion':1,'kind':'cinebench-result','source':source,'configuration':cfg,'status':'preflight_only','gpuCertified':False,
                 'coverage':{'expectedSeries':len(cases)*2,'observedSeries':0,'completeSeries':0,'errors':0,'visualSeries':0},'series':[],'comparisons':[]}
        canonical(summary);return summary,files
    # Old CineBench writes this report in finally; its presence distinguishes
    # finalized results from a partial live writer. Its contents are not read.
    try:
        s=(directory/'diagnostico.md').lstat();need(stat.S_ISREG(s.st_mode) and not getattr(s,'st_file_attributes',0)&0x400 and 0<s.st_size<=8*1024*1024,'El banco aún no ha finalizado.')
    except OSError:raise SyncError('El banco aún no ha finalizado.') from None
    groups=read_raw(read_regular(directory/'raw.jsonl',MAX_RAW),cases,cfg,directory)
    bad=set(); global_failure=False; diagnostic_only=False
    for e in errors:
        e=obj(e);k=e.get('key');b=e.get('b')
        if k is not None or b is not None:
            # Never include reason text, even when classifying a known error.
            if type(k) is str and k in cases and b in ('P','R'):bad.add((k,b))
            else:global_failure=True
        elif e.get('reason')=='Solo diagnóstico. Hay adaptadores software o sin identificar':diagnostic_only=True
        else:global_failure=True
    visual_raw=read_optional(directory/'visual.json',MAX_JSON)
    visual=obj(parse_json(visual_raw)) if visual_raw is not None else {}
    repeats=obj(visual.get('repeat',{}));paired=obj(visual.get('P_to_R',{}));noise=obj(visual.get('noise',{}))
    repeat_keys={k+'_'+b for k in cases for b in ('P','R')}
    need(set(repeats)<=repeat_keys and set(paired)<=set(cases) and set(noise)<=set(cases))
    series=[];devices={};complete=set()
    for (key,b),g in sorted(groups.items()):
        required={('warm',i) for i in range(cfg['warmup'])}|{('run',i) for i in range(cfg['repeat'])}
        if b=='R' and cfg['referenceSpp']:required.add(('ref',0))
        if set(g['rows'])!=required or (key,b) in bad or g['uniform']:continue
        rr=[g['rows']['run',i] for i in range(cfg['repeat'])]
        fields=set.intersection(*(set(r) for r in rr));metrics={f:quantiles([r[f] for r in rr]) for f in sorted(fields)}
        slot=devices.setdefault((b,g['adapter']),len(devices)+1)
        row={'case':key,**cases[key],'backend':b,'spp':cfg['spp'] if b=='R' else None,'samples':cfg['repeat'],'hardwareClass':g['kind'],
             'vendor':g['vendor'],'adapterGroup':slot,'initMs':round(g['initMs'],3),'importMs':round(g['importMs'],3),'metrics':metrics}
        rkey=key+'_'+b
        if rkey in repeats:
            items=seq(repeats[rkey],cfg['repeat']-1);need(len(items)==cfg['repeat']-1)
            valid=[visual_metrics(v) for v in items];row['visualRepeatMAE']=quantiles([v['maeRGB'] for v in valid])
        series.append(row);complete.add((key,b))
    need(series,'No hay series completas y verificables; no se publica un resultado vacío.')
    comparisons=[]
    for k,v in sorted(paired.items()):
        metrics=visual_metrics(v)
        if (k,'P') in complete and (k,'R') in complete:comparisons.append({'kind':'P_to_R','case':k,'metrics':metrics})
    for k,v in sorted(noise.items()):
        metrics=visual_metrics(v);need(cfg['referenceSpp']>0)
        if (k,'R') in complete:comparisons.append({'kind':'R_reference','case':k,'metrics':metrics})
    vis_count=sum('visualRepeatMAE' in x for x in series)
    full_visual=vis_count==len(series) and len(comparisons)==len(cases)*(1+bool(cfg['referenceSpp']))
    status='partial'
    if len(complete)==len(cases)*2 and full_visual and not bad and not global_failure:
        if diagnostic_only or any(r['hardwareClass']!='hardware_probable' for r in series):status='diagnostic'
        elif not errors:status='complete'
    summary={'schemaVersion':1,'kind':'cinebench-result','source':source,'configuration':cfg,'status':status,'gpuCertified':False,
             'coverage':{'expectedSeries':len(cases)*2,'observedSeries':len(groups),'completeSeries':len(series),'errors':len(errors),'visualSeries':vis_count},'series':series,'comparisons':comparisons}
    canonical(summary);return summary,files

def validate_public_summary(summary,files):
    """Independent allowlist at the publication boundary, before any network."""
    s=obj(summary);need(set(s)=={'schemaVersion','kind','source','configuration','status','gpuCertified','coverage','series','comparisons'})
    need(type(s['schemaVersion']) is int and s['schemaVersion']==1 and s['kind']=='cinebench-result' and s['gpuCertified'] is False)
    status=enum(s['status'],{'complete','partial','diagnostic'});source=obj(s['source'])
    need(set(source)=={'commit','srcTree','examplesTree','benchmarkScriptSha256','referenceEngine'})
    for k in ('commit','srcTree','examplesTree'):hex_value(source[k],HEX40)
    hex_value(source['benchmarkScriptSha256'],HEX64);boolean(source['referenceEngine']);need(source['referenceEngine']==({'src':source['srcTree'],'examples':source['examplesTree']}==BASE_TREES))
    cfg=obj(s['configuration']);need(set(cfg)=={'suite','width','height','spp','referenceSpp','repeat','warmup','motion'})
    enum(cfg['suite'],{'smoke','core','full'});w=integer(cfg['width'],160,1920);h=integer(cfg['height'],90,1080);need(w*9==h*16)
    spp=integer(cfg['spp'],1,4096);ref=integer(cfg['referenceSpp'],0,4096);need(ref==0 or ref>spp)
    repeat=integer(cfg['repeat'],2,100);integer(cfg['warmup'],1,50);motion=integer(cfg['motion'],0,233)
    expected_paths=HTTP_FILES|({'examples/films.js'} if motion else set());files=obj(files);need(set(files)==expected_paths)
    for f in files.values():
        f=obj(f);need(set(f)=={'sha256','bytes'});hex_value(f['sha256'],HEX64);integer(f['bytes'],1,2*1024*1024)
    keys=set(PUBLIC_CASES)|{f'transfer-{i}' for i in range(motion)}
    coverage=obj(s['coverage']);need(set(coverage)=={'expectedSeries','observedSeries','completeSeries','errors','visualSeries'})
    n=integer(coverage['expectedSeries'],2,2*len(keys));need(n%2==0)
    observed=integer(coverage['observedSeries'],1,n);complete_count=integer(coverage['completeSeries'],1,observed);integer(coverage['errors'],0,2000);vis_count=integer(coverage['visualSeries'],0,complete_count)
    rows=seq(s['series'],n);need(len(rows)==complete_count)
    pairs=set();slots={};actual_visual=0
    def qcheck(v,bound):
        v=obj(v);need(set(v)=={'p50','p95','max'});a=[number(v[k],0,bound) for k in ('p50','p95','max')];need(a==sorted(a))
    for r in rows:
        r=obj(r);required={'case','time','triangles','lights','finite','gaussian','extended','backend','spp','samples','hardwareClass','vendor','adapterGroup','initMs','importMs','metrics'}
        need(required<=set(r)<=required|{'visualRepeatMAE'})
        k=enum(r['case'],keys);b=enum(r['backend'],{'P','R'});need((k,b) not in pairs);pairs.add((k,b))
        expected_t=2 if k in PUBLIC_CASES else .3+int(k.split('-')[1])/25
        need(abs(number(r['time'],0,100)-expected_t)<1e-10);integer(r['triangles'],1,1_000_000);integer(r['lights'],0,16)
        for f in ('finite','gaussian','extended'):boolean(r[f])
        need(r['spp'] is None if b=='P' else integer(r['spp'],1,4096)==spp);need(integer(r['samples'],2,100)==repeat)
        kind=enum(r['hardwareClass'],KIND);v=enum(r['vendor'],{'unknown','nvidia','amd','intel','apple','qualcomm','arm'});need(kind=='hardware_probable' or v=='unknown')
        idx=integer(r['adapterGroup'],1,len(rows));need(slots.setdefault(idx,(b,kind,v))==(b,kind,v))
        number(r['initMs'],0,100_000_000);number(r['importMs'],0,100_000_000)
        metrics=obj(r['metrics']);allowed=set(TIME_FIELDS)|set(MEM_FIELDS.values());need(set(metrics)<=allowed)
        need({'frameMs','prepMs','renderMs','frameWallMs','captureMs','hostMs','diskMs'}<=set(metrics));need(b=='P' or {'verifyMs','presentMs'}<=set(metrics))
        for f,v0 in metrics.items():qcheck(v0,(1<<20) if f in MEM_FIELDS.values() else 100_000_000)
        if 'visualRepeatMAE' in r:qcheck(r['visualRepeatMAE'],255);actual_visual+=1
    need(actual_visual==vis_count and set(slots)==set(range(1,len(slots)+1)))
    compared=set()
    for c in seq(s['comparisons'],n):
        c=obj(c);need(set(c)=={'kind','case','metrics'});k=enum(c['case'],keys);kind=enum(c['kind'],{'P_to_R','R_reference'});need((kind,k) not in compared);compared.add((kind,k))
        need((k,'R') in pairs and ((k,'P') in pairs if kind=='P_to_R' else ref>0))
        need(set(obj(c['metrics']))==set(VISUAL_FIELDS)); visual_metrics(c['metrics'])
    if status!='partial':
        need(complete_count==n and actual_visual==n and len(compared)==(n//2)*(1+bool(ref)))
        if status=='complete':need(coverage['errors']==0 and all(r['hardwareClass']=='hardware_probable' for r in rows))
        else:need(any(r['hardwareClass']!='hardware_probable' for r in rows) or coverage['errors']>0)
    return canonical(s)

# Remote operations below are reached only after explicit opted-in sync; no
# untrusted source data is used as a URL, ref, shell command or arbitrary arg.
class Commands:
    def __init__(self):
        self.git_env={k:v for k,v in os.environ.items() if not k.startswith('GIT_')}
        self.git_env.update(GIT_CONFIG_NOSYSTEM='1',GIT_CONFIG_GLOBAL=os.devnull,GIT_TERMINAL_PROMPT='0',GIT_LFS_SKIP_SMUDGE='1')
        self.gh_env={k:v for k,v in os.environ.items() if k not in ('GH_DEBUG','GH_REPO','GH_HOST')}
        self.gh_env.update(GH_PROMPT_DISABLED='1',GH_NO_UPDATE_NOTIFIER='1')
    def run(self,program,args,cwd,ok=True):
        try:
            p=subprocess.run([program,*args],cwd=cwd,env=self.git_env if program=='git' else self.gh_env,stdin=subprocess.DEVNULL,
                             stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=240,check=False)
        except (OSError,subprocess.TimeoutExpired): raise SyncError('No se pudo ejecutar Git o GitHub CLI. Comprueba instalación y autenticación.') from None
        if ok and p.returncode!=0:raise SyncError('Git/GitHub CLI no completó la operación. Comprueba acceso; puedes reintentar el mismo resultado.')
        return p
    def git(self,cwd,*args,ok=True):
        return self.run('git',['-c','core.hooksPath='+os.devnull,'-c','credential.helper=','-c','credential.helper=!gh auth git-credential',*args],cwd,ok)
    def gh(self,cwd,*args,ok=True):return self.run('gh',list(args),cwd,ok)

def git_text(cmd,cwd,*args):
    try:return cmd.git(cwd,*args).stdout.decode('ascii').strip()
    except UnicodeError:raise SyncError('Git devolvió una identidad inesperada.') from None

def blob_matches(blob,expected_sha,expected_bytes=None):
    """Match exact Git bytes or complete CRLF conversion of allowlisted UTF-8 LF text."""
    if (expected_bytes is None or expected_bytes==len(blob)) and hashlib.sha256(blob).hexdigest()==expected_sha:
        return True
    if b'\n' not in blob or b'\r' in blob or blob.startswith(b'\xef\xbb\xbf'):
        return False
    try:text=blob.decode('utf-8',errors='strict')
    except UnicodeDecodeError:return False
    if any((ord(c)<32 or 127<=ord(c)<=159 or c=='\ufeff') and c not in '\n\t' for c in text):return False
    if expected_bytes is not None and expected_bytes!=len(blob)+blob.count(b'\n'):return False
    return hashlib.sha256(blob.replace(b'\n',b'\r\n')).hexdigest()==expected_sha

def verify_provenance(cmd,repo,summary,files):
    src=summary['source'];commit=hex_value(src['commit'],HEX40)
    need(cmd.git(repo,'merge-base','--is-ancestor',commit,'HEAD',ok=False).returncode==0,
         'El commit medido no pertenece al historial de la release autorizada.')
    for key,sub in (('srcTree','src'),('examplesTree','examples')):
        need(git_text(cmd,repo,'rev-parse',commit+':cineforge/'+sub)==src[key],'Árbol medido distinto del commit oficial.')
    runner=cmd.git(repo,'show',commit+':cineforge/scripts/cinebench.py').stdout
    need(blob_matches(runner,src['benchmarkScriptSha256']),'El ejecutor medido no coincide con el commit oficial.')
    for name,p in files.items():
        need(name in HTTP_FILES|{'examples/films.js'})
        b=cmd.git(repo,'show',commit+':cineforge/'+name).stdout
        need(blob_matches(b,p['sha256'],p['bytes']),'Un archivo HTTP medido difiere del commit oficial.')

def verify_existing_branch(cmd,repo,head,path,data):
    hex_value(head,HEX40)
    parents=git_text(cmd,repo,'show','-s','--format=%P',head).split();need(len(parents)==1,'Rama de resultado existente no válida.')
    need(cmd.git(repo,'merge-base','--is-ancestor',parents[0],'HEAD',ok=False).returncode==0,'Rama de resultado ajena a release.')
    delta=git_text(cmd,repo,'diff-tree','--no-commit-id','--name-status','-r',parents[0],head)
    need(delta=='A\t'+path,'Rama de resultado contiene cambios distintos del resumen.')
    mode=git_text(cmd,repo,'ls-tree',head,'--',path).split()
    need(len(mode)==4 and mode[0]=='100644' and mode[1]=='blob' and mode[3]==path)
    need(cmd.git(repo,'show',head+':'+path).stdout==data,'Rama de resultado contiene otros datos.')

def remote_head(cmd,repo,branch):
    s=git_text(cmd,repo,'ls-remote','--heads',REMOTE,'refs/heads/'+branch)
    if not s:return None
    a=s.split();need(len(a)==2 and a[1]=='refs/heads/'+branch,'Referencia remota ambigua.')
    return hex_value(a[0],HEX40)

def find_pr(cmd,repo,branch):
    p=cmd.gh(repo,'pr','list','--repo','github.com/'+REPO,'--base',BASE,'--head',branch,'--state','all','--limit','10','--json','number,state,isDraft,url,headRefName,headRepositoryOwner,headRepository,isCrossRepository,baseRefName,headRefOid')
    rows=seq(parse_json(p.stdout),10);need(len(rows)<=1,'Hay varios PR de resultado; revisión manual necesaria.')
    if not rows:return None
    r=obj(rows[0]);owner=obj(r.get('headRepositoryOwner'));head_repo=obj(r.get('headRepository'));need(owner.get('login')=='m4ndingo' and head_repo.get('name')=='flametin' and r.get('isCrossRepository') is False and r.get('headRefName')==branch and r.get('baseRefName')==BASE)
    n=integer(r.get('number'),1,2**31-1);need(r.get('url')==f'https://github.com/{REPO}/pull/{n}')
    state=enum(r.get('state'),{'OPEN','CLOSED','MERGED'});boolean(r.get('isDraft'));hex_value(r.get('headRefOid'),HEX40)
    return r

def fetch_head(cmd,repo,ref,expected):
    cmd.git(repo,'fetch','--no-tags',REMOTE,ref)
    head=git_text(cmd,repo,'rev-parse','FETCH_HEAD');need(head==expected,'La rama remota cambió durante la comprobación; reintenta.')
    return head

def existing_pr(cmd,repo,r,path,data):
    head=fetch_head(cmd,repo,'refs/pull/'+str(r['number'])+'/head',r['headRefOid'])
    verify_existing_branch(cmd,repo,head,path,data)
    label={'OPEN':'borrador abierto' if r['isDraft'] else 'abierto, revisión manual','CLOSED':'cerrado','MERGED':'fusionado'}[r['state']]
    print('PR previo verificado: '+label+'. No se cambia su estado.')
    return r['url']

def publish(summary,files,cmd=None):
    data=validate_public_summary(summary,files); digest=hashlib.sha256(data).hexdigest();commit=hex_value(summary['source']['commit'],HEX40)
    branch=PREFIX+commit[:12]+'-'+digest; path=RESULT_ROOT+'/'+commit+'/'+digest+'.json'
    title=TITLE+' '+commit[:12]+' '+digest[:12]
    body='Resumen numérico CineBench saneado. Estado: '+summary['status']+'. GPU física no certificada. Sin imágenes, logs, datos de dispositivo ni aprobación automática. Revisar antes de fusionar.'
    cmd=cmd or Commands()
    with tempfile.TemporaryDirectory(prefix='cinebench-sync-') as tmp:
        root=Path(tmp);repo=root/'repo'
        cmd.gh(root,'auth','status','--hostname','github.com')
        cmd.git(root,'clone','--no-checkout','--single-branch','--branch',BASE,REMOTE,str(repo))
        base_sha=git_text(cmd,repo,'rev-parse','HEAD');hex_value(base_sha,HEX40)
        need(remote_head(cmd,repo,BASE)==base_sha,'Release cambió durante la preparación; reintenta.')
        verify_provenance(cmd,repo,summary,files)
        r=find_pr(cmd,repo,branch)
        if r:return existing_pr(cmd,repo,r,path,data)
        # If a result has already been accepted and its PR isn't returned,
        # do not republish or overwrite the immutable digest-named file.
        exists=cmd.git(repo,'show','HEAD:'+path,ok=False)
        if exists.returncode==0:
            need(exists.stdout==data,'Resultado existente distinto del resumen.');print('El resumen ya está en release.');return None
        head=remote_head(cmd,repo,branch)
        if head:
            verify_existing_branch(cmd,repo,fetch_head(cmd,repo,'refs/heads/'+branch,head),path,data)
        else:
            cmd.git(repo,'checkout','--detach',base_sha)
            parent=repo
            for part in path.split('/')[:-1]:
                parent/=part
                try:parent.mkdir()
                except FileExistsError:pass
                need(is_plain_dir(parent),'Ruta de resultado no regular en la copia pública.')
            dst=repo/path
            try:
                with dst.open('xb') as f:f.write(data)
            except OSError:raise SyncError('No se pudo crear el archivo exclusivo de resumen.') from None
            cmd.git(repo,'add','--',path)
            need(git_text(cmd,repo,'diff','--cached','--name-status')=='A\t'+path)
            cmd.git(repo,'diff','--cached','--check')
            cmd.git(repo,'-c','user.name=CineBench','-c','user.email=cinebench@users.noreply.github.com','commit','-m',title)
            head=git_text(cmd,repo,'rev-parse','HEAD')
            need(git_text(cmd,repo,'diff-tree','--no-commit-id','--name-status','-r',base_sha,head)=='A\t'+path)
            need(remote_head(cmd,repo,BASE)==base_sha,'Release cambió antes de publicar; reintenta.')
            # Empty expected lease is create-only: never rewrite an existing ref.
            push=cmd.git(repo,'push','--force-with-lease=refs/heads/'+branch+':',REMOTE,'HEAD:refs/heads/'+branch,ok=False)
            found=remote_head(cmd,repo,branch);need(found is not None,'No se creó la rama; comprueba permisos GitHub y reintenta.')
            if push.returncode!=0 or found!=head:
                # Race or connection interrupted: verify the existing immutable branch, never overwrite.
                cmd.git(repo,'checkout','--detach',base_sha)
                verify_existing_branch(cmd,repo,fetch_head(cmd,repo,'refs/heads/'+branch,found),path,data)
            head=found
        created=cmd.gh(repo,'pr','create','--repo','github.com/'+REPO,'--base',BASE,'--head',branch,'--draft','--title',title,'--body',body,ok=False)
        if created.returncode==0:
            try:url=created.stdout.decode('ascii').strip()
            except UnicodeError:raise SyncError('PR creado; URL no verificada. Reintenta el mismo resultado.') from None
            need(PR_URL.fullmatch(url),'PR creado; URL no verificada. Reintenta el mismo resultado.')
        # Verify the actual PR even on interrupted creation; no silent duplicate.
        r=find_pr(cmd,repo,branch)
        need(r is not None,'La rama saneada existe, pero falta crear/verificar el PR. Reintenta con la misma carpeta.')
        need(r['headRefOid']==head and r['isDraft'] and r['state']=='OPEN','El PR no es el borrador esperado; revisar en GitHub.')
        return r['url']

def main(argv=None):
    p=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    p.add_argument('--sync-gh',action='store_true');p.add_argument('--sync-existing',type=Path);p.add_argument('--sync-dry-run',action='store_true');p.add_argument('--out',type=Path)
    a,rest=p.parse_known_args(argv)
    need(a.sync_gh,'Usa npm run bench:gpu:sync para autorizar este PR de resumen.')
    try:require_benchmarks_checkout()
    except ValueError as e:raise SyncError(str(e)) from None
    need(not any(x in rest for x in ('--test','--sync-gh','--sync-existing','--sync-dry-run')))
    if a.sync_existing is not None:
        need(not rest and a.out is None,'--sync-existing no se combina con opciones de render.')
        try:folder=validated_benchmarks_path(a.sync_existing)
        except ValueError as e:raise SyncError(str(e)) from None
        bench_exit=None
    else:
        need(a.sync_dry_run or '--preflight' not in rest,'Un preflight CPU solo admite --sync-dry-run.')
        try:folder=validated_benchmarks_path(a.out or default_benchmarks_root()/datetime.now().strftime('%Y%m%d-%H%M%S-%f'))
        except ValueError as e:raise SyncError(str(e)) from None
        bench=subprocess.run([sys.executable,'scripts/cinebench.py',*rest,'--out',str(folder)])
        bench_exit=bench.returncode
        need(bench_exit in (0,2),'El banco no terminó; no se sincroniza.')
    summary,files=build_summary(folder,allow_preflight=a.sync_dry_run)
    if a.sync_dry_run:
        print('Vista previa saneada local, sin verificar la ascendencia remota ni publicar:')
        print(canonical(summary).decode('ascii'),end='')
    else:
        url=publish(summary,files)
        if url:print('Resultado CineBench en GitHub (revisar, no se fusiona automáticamente): '+url)
    return 2 if bench_exit==2 or summary['status'] in ('partial','diagnostic') else 0

if __name__=='__main__':
    try: sys.exit(main())
    except SyncError as e:
        print('CineBench sync: '+str(e),file=sys.stderr);sys.exit(2)
    except (OSError,ValueError,TypeError,OverflowError,RecursionError,KeyError):
        print('CineBench sync: datos locales inválidos o entorno no disponible; no se publica el contenido sin verificar.',file=sys.stderr);sys.exit(2)
