#!/usr/bin/env python3
"""Real native EGL/GLES neutral-study captures with frozen dependency hashes.
Pairs share camera, gray material, light, and a common affine normalization.
A dependency change aborts review; no proof or approval is inferred.
"""
import argparse,json,pathlib,subprocess,time,re,hashlib
from PIL import Image,ImageDraw
ROOT=pathlib.Path(__file__).resolve().parents[1]
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('--module',required=True,help='local neutral descriptor basename in examples/');p.add_argument('--prefix',required=True)
 p.add_argument('--output',type=pathlib.Path,required=True);p.add_argument('--width',type=int,default=640);p.add_argument('--height',type=int,default=480)
 p.add_argument('--element',required=True,action='append');p.add_argument('--dependency',required=True,action='append',help='scene/generator source relative to repo; repeated')
 p.add_argument('--dedup-unchanged',action='store_true',help='Only one genuine capture of identical A/B source geometry');p.add_argument('--alternate-view',action='store_true');p.add_argument('--alternate-element',action='append',default=[],help='Optional select kinds for second angle even without --alternate-view')
 a=p.parse_args()
 assert a.width>=320 and a.height>=240 and re.fullmatch(r'[A-Za-z0-9_-]+\.js',a.module) and re.fullmatch(r'[a-z0-9_-]+',a.prefix)
 assert len(set(a.element))==len(a.element) and all(re.fullmatch(r'[a-z0-9_-]+',k) for k in a.element)
 out=a.output.resolve();out.mkdir(parents=True,exist_ok=True)
 source=ROOT/'examples'/a.module
 paths=[source,ROOT/'examples/neutral-element-study.js',ROOT/'src/geometry.js',ROOT/'src/math.js',ROOT/'src/renderer.js',ROOT/'scripts/native_preview.py',ROOT/'scripts/export_scene.js']
 for f in a.dependency:
  path=(ROOT/f).resolve();assert path.is_relative_to(ROOT),'dependency outside project';paths.append(path)
 paths=list(dict.fromkeys(paths))
 frozen={str(x.relative_to(ROOT)):digest(x) for x in paths}
 def verify_frozen():
  for x in paths:
   if digest(x)!=frozen[str(x.relative_to(ROOT))]:raise RuntimeError('source changed during diagnostic: '+str(x))
 code=f"import {{diagnosticMetadata}} from './examples/{a.module}';console.log(JSON.stringify(diagnosticMetadata(JSON.parse(process.argv[1]))));"
 metadata=json.loads(subprocess.check_output(['node','--input-type=module','-e',code,json.dumps(a.element)],cwd=ROOT,text=True).strip().splitlines()[-1])
 rows=[]
 for kind in a.element:
  m=next(x for x in metadata if x['kind']==kind)
  renders={}
  identicalGeometry=m['sourceBounds']['before']['geometry_sha256']==m['sourceBounds']['after']['geometry_sha256']
  states=('after',) if a.dedup_unchanged and identicalGeometry else ('before','after')
  for view,t in [('main',.5)]+([('alternate',1.5)] if a.alternate_view or kind in a.alternate_element else []):
   for state in states:
    film=a.prefix+'-'+kind+'-'+state
    command=['python',str(ROOT/'scripts/native_preview.py'),'--module',source.name,'--film',film,'--time',str(t),'--width',str(a.width),'--height',str(a.height),'--shadow','2048','--output',str(out)]
    verify_frozen();started=time.perf_counter();log=subprocess.check_output(command,cwd=ROOT,text=True,stderr=subprocess.STDOUT);elapsed=time.perf_counter()-started;verify_frozen()
    path=out/(film+'.png');dest=out/(kind+'-'+state+('-alt' if view=='alternate' else '')+'.png');path.replace(dest)
    print(log,flush=True)
    with Image.open(dest) as im:im.load();assert im.size==(a.width,a.height)
    adapter=re.search(r'^GPU:\s*(.+)$',log,re.M)
    native=re.search(r'offline frames rendered and saved in ([\d.]+)s',log)
    renders[view+'-'+state]={'image':dest.name,'sha256':digest(dest),'wall_seconds':elapsed,'native_render_save_seconds':float(native.group(1)) if native else None,'adapter':adapter.group(1) if adapter else 'unknown','time':t,'log':log}
  identical=[v for v in ('main','alternate') if v+'-before' in renders and renders[v+'-before']['sha256']==renders[v+'-after']['sha256']]
  # Unchanged geometry/equal raster still evidence of no visible change; don't
  # mislabel it as a genuine before/after improvement. Retain the report for QA.
  rows.append({**m,'renders':renders,'identicalGeometry':identicalGeometry,'identicalViews':identical,'diagnosticStatus':'unchanged' if identicalGeometry or 'main' in identical else 'reviewPending'})
 thumb=(400,300);label=38;sheet=Image.new('RGB',(thumb[0]*2,(thumb[1]+label)*len(rows)),(24,28,33));draw=ImageDraw.Draw(sheet)
 for i,row in enumerate(rows):
  y=i*(thumb[1]+label);single='main-before' not in row['renders']
  if single:draw.text((10,y+9),row['kind'].upper()+' · MISMA GEOMETRÍA A/B',fill='white')
  else:
   draw.text((10,y+9),row['kind'].upper()+' · BASE',fill='white');draw.text((410,y+9),row['kind'].upper()+' · REFINADO',fill='white')
  for col,state in enumerate(('before','after')):
   if 'main-'+state not in row['renders']:continue
   with Image.open(out/row['renders']['main-'+state]['image']) as im:
    im.thumbnail(thumb,Image.Resampling.LANCZOS);sheet.paste(im,(col*thumb[0]+(thumb[0]-im.width)//2,y+label+(thumb[1]-im.height)//2))
 sheet.save(out/'comparison.jpg',quality=91)
 report={'description':'Native renderer neutral geometry isolation, not a crop of a full render; no aesthetic score. Optional representative-level translation removed; common normalization preserves relative geometry and size differences. Ground gap from actual transformed bounds only; contact or interference of components still needs inspection.','backend':'native EGL/GLES3 renderer (not browser)','samples':None,'resolution':[a.width,a.height],'shadowMap':2048,'neutral':True,'frozen_sources_sha256':frozen,'elements':rows,'comparison':'comparison.jpg'}
 verify_frozen();(out/'report.json').write_text(json.dumps(report,indent=2))
if __name__=='__main__':main()
