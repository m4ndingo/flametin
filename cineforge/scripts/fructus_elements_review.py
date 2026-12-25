#!/usr/bin/env python3
"""Real native GLES neutral FRUCTUS element study, plus non-aesthetic geometry report.
Every comparison uses one common normalization, camera, light and matte gray
material across its pair. The floor is shared; no per-variant fitting/grounding.
This is isolated element evidence, not the registered cinematic scene or GPU speed.
"""
import argparse,json,pathlib,subprocess,time,re,hashlib
from PIL import Image,ImageDraw,ImageFont
ROOT=pathlib.Path(__file__).resolve().parents[1]
ELEMENTS=('apple','pear','orange','basket','stall')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--output',type=pathlib.Path,default=ROOT/'proof/research/fructus/elements');p.add_argument('--width',type=int,default=640);p.add_argument('--height',type=int,default=480);p.add_argument('--element',choices=ELEMENTS,action='append');p.add_argument('--alternate-view',action='store_true',help='Also render matched alternate camera for parallax evidence');a=p.parse_args()
 assert a.width>=320 and a.height>=240
 out=a.output.resolve();out.mkdir(parents=True,exist_ok=True)
 source=ROOT/'examples/fructus-elements-diagnostic.js'
 paths=[source,ROOT/'examples/research-fructus.js',ROOT/'src/fruit-geometry.js',ROOT/'src/geometry.js',ROOT/'src/organic-geometry.js',ROOT/'src/renderer.js']
 frozen={str(x.relative_to(ROOT)):digest(x) for x in paths}
 def verify_frozen():
  for x in paths:
   if digest(x)!=frozen[str(x.relative_to(ROOT))]:raise RuntimeError('source changed during diagnostic: '+str(x))
 elements=a.element or ELEMENTS
 code="import {diagnosticMetadata} from './examples/fructus-elements-diagnostic.js'; console.log(JSON.stringify(diagnosticMetadata(JSON.parse(process.argv[1]))));"
 metadata=json.loads(subprocess.check_output(['node','--input-type=module','-e',code,json.dumps(elements)],cwd=ROOT,text=True).strip().splitlines()[-1])
 rows=[];artifact_paths=[]
 for kind in elements:
  m=next(x for x in metadata if x['kind']==kind)
  renders={}
  for view,t in [('main',.5)]+([('alternate',1.5)] if a.alternate_view else []):
   for state in ('before','after'):
    film='fructus-'+kind+'-'+state
    command=['python',str(ROOT/'scripts/native_preview.py'),'--module',source.name,'--film',film,'--time',str(t),'--width',str(a.width),'--height',str(a.height),'--shadow','2048','--output',str(out)]
    verify_frozen();started=time.perf_counter();log=subprocess.check_output(command,cwd=ROOT,text=True,stderr=subprocess.STDOUT);elapsed=time.perf_counter()-started;verify_frozen()
    path=out/(film+'.png');dest=out/(kind+'-'+state+('-alt' if view=='alternate' else '')+'.png');path.replace(dest)
    print(log,flush=True)
    with Image.open(dest) as im:im.load();assert im.size==(a.width,a.height)
    adapter=re.search(r'^GPU:\s*(.+)$',log,re.M)
    adapter=adapter.group(1) if adapter else 'unknown'
    native=re.search(r'offline frames rendered and saved in ([\d.]+)s',log)
    renders[view+'-'+state]={'image':dest.name,'sha256':digest(dest),'wall_seconds':elapsed,'native_render_save_seconds':float(native.group(1)) if native else None,'adapter':adapter,'time':t,'log':log}
    artifact_paths.append(dest)
   if renders[view+'-before']['sha256']==renders[view+'-after']['sha256']:raise RuntimeError('invalid comparison: identical output '+kind)
  rows.append({**m,'renders':renders})
 # Layout copies only; originals retained exactly.
 thumb=(400,300);label=38;sheet=Image.new('RGB',(thumb[0]*2, (thumb[1]+label)*len(rows)),(24,28,33));draw=ImageDraw.Draw(sheet)
 for i,row in enumerate(rows):
  y=i*(thumb[1]+label);draw.text((10,y+9),row['kind'].upper()+' · BASE',fill='white');draw.text((410,y+9),row['kind'].upper()+' · REFINADO',fill='white')
  for col,state in enumerate(('before','after')):
   with Image.open(out/row['renders']['main-'+state]['image']) as im:
    im.thumbnail(thumb,Image.Resampling.LANCZOS);sheet.paste(im,(col*thumb[0]+(thumb[0]-im.width)//2,y+label+(thumb[1]-im.height)//2))
 sheet.save(out/'comparison.jpg',quality=91)
 report={'description':'Independently rendered neutral objects, not a crop of the scene; no aesthetic score. Common normalization preserves relative differences within each pair. Ground gap from actual transformed bounds only; contact or interference of internal components needs visual inspection.','backend':'native EGL/GLES3 renderer (not browser)','samples':None,'resolution':[a.width,a.height],'shadowMap':2048,'neutral':True,'frozen_sources_sha256':frozen,'source_sha256':digest(source),'scene_sha256':digest(ROOT/'examples/research-fructus.js'),'generator_sha256':digest(ROOT/'src/fruit-geometry.js') if (ROOT/'src/fruit-geometry.js').exists() else None,'elements':rows,'comparison':'comparison.jpg'}
 verify_frozen()
 (out/'report.json').write_text(json.dumps(report,indent=2))
if __name__=='__main__':main()
