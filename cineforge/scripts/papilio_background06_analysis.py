#!/usr/bin/env python3
"""Read only measured GPU readback + real P/R images for the backdrop study.
No quality scores are inferred from statistics; F is independent framing.
"""
import hashlib,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
root=Path(__file__).resolve().parents[1]
b=root/'proof/research/papilio'
base=b/'refine05-raised-combined';dense=b/'refine06-background';sparse=b/'refine06-background-subdued'
def digest(path): return hashlib.sha256(path.read_bytes()).hexdigest()
def load(p): return json.loads(p.read_text())
def guide(p): return np.fromfile(p/'diagnostic/guides.bin',dtype='<f4').reshape(216,384,4)
def rgb(p): return np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
def render(folder,name):
 r=folder/'R/frame.png';p=folder/'P'/f'{name}.png';rr=folder/'R/report.json'
 report=load(rr);x=rgb(r);y=rgb(p);l=x@np.array([.2126,.7152,.0722]);
 # same integer ROI as guide measurement, normalized to the exact 640x360
 # transport. Display-space error, NOT a perceptual/physical quality score.
 roi=np.s_[8:55,192:422];delta=np.abs(x-y)
 return dict(module=name,artifacts={str(q.relative_to(root)):digest(q) for q in [r,p,rr]},scene=report['scene'],adapter=report['adapter'],geometryProbe=report['geometryProbe'],hitFraction=report['hit_fraction'],samples=report['samples'],resolution=report['resolution'],accumSha256=report['accum_sha256'],finiteAccum=report['finite_accum'],exactSampleCount=report['exact_sample_count'],displayLuma8bitBackgroundROI={'mean':float(l[roi].mean()),'std':float(l[roi].std())},displayRgbAbsoluteDifferencePR={'whole':float(delta.mean()),'backgroundROI':float(delta[roi].mean())})
x=guide(base);y=guide(sparse);roi=np.s_[5:33,115:253,3]
fg=(x[:,:,3]>0)&(x[:,:,3]<12);d=np.abs(x[:,:,3]-y[:,:,3])[fg];before=x[roi];after=y[roi]
assert before.size==3864 and int((before<=0).sum())==3859
assert np.isfinite(y).all() and (after>0).all() and (d==0).all()
result={'study':'CineForge PAPILIO · opt-in real world-space backdrop only',
 'method':'Same authored t4/640x360/24 spp, scene except papilio-distant-garden replaced by generated rooted plants and ground. Native WGSL llvmpipe CPU software; fixed frozen F independent, no DOF, texture, generated background image, reference compositing or physical device benchmark. Same nominal 384x216 diagnostic first rays from exact kernel; no image metric represents aesthetics.',
 'reference':{'path':str((b/'reference-original.png').relative_to(root)),'sha256':digest(b/'reference-original.png')},
 'renderBaseline':render(base,'papilio-refine05-raised-combined'),
 'dense':render(dense,'papilio-refine06-background'),
 'subdued':render(sparse,'papilio-refine06-background-subdued'),
 'timingsSecondsWall':{'denseR24':58.976,'denseP':5.501,'subduedR24':58.555,'subduedP':8.390,'subduedDiagnostic1':41.681,'note':'Measured shell elapsed times include native startup, shader compilation, contention; not sustained GPU throughput.'},
 'diagnostic':{'baselineReport':load(base/'diagnostic/report.json')['diagnostics'],'subduedReport':load(sparse/'diagnostic/report.json')['diagnostics'],'geometryProbe':load(sparse/'diagnostic/report.json')['geometryProbe'],'guideHashes':[digest(base/'diagnostic/guides.bin'),digest(sparse/'diagnostic/guides.bin')], 'backgroundROI':{'pixelBoundsXYXYHalfOpen':[115,5,253,33],'pixels':int(before.size),'baselineMisses':int((before<=0).sum()),'subduedMisses':int((after<=0).sum()),'subduedFirstHitDepth':{'min':float(after.min()),'median':float(np.median(after)),'max':float(after.max())}},'nearForegroundBaselineDepthLt12':{'pixels':int(fg.sum()),'exactlyPreserved':int((d==0).sum()),'maxAbsoluteDifference':float(d.max())}},
 'decision':'Subdued preferred as opt-in test: broad physical ground shadows and spaced, lower-contrast shapes improve backdrop separation versus repetitive dense leaves with +8532 tris vs original. Still visible sharp stems/leaf silhouettes, dull shaded ground and no true lens defocus; reference has broad natural defocused patches and warm separation. Do not equate complete first-ray coverage or P/R error with photographic quality. Retain both alternatives, independently review before using in combined candidate.',
 'limits':['Raster excludes distant castShadow:false from shadow map while physical rays interact with real foliage/soil; resulting background shadow contrast differs P/R.','Leaves are smoothly closed, no texture; distant stylization visible, do not claim botanical realism. Fixed camera only selects world planting once.','Stem base centers derive from analytic terrain; triangle audit shows 7/42 dense and 3/13 subdued centerline points slightly above coarse mesh (max .065/.043 world units), not a precise root-contact guarantee; see stem-base-audit.json.','Original F not registered to P/R pixels.','Near-depth exact proves preserved primary visibility at sampled resolution; lighting/secondary bounces can legitimately differ. No device claim.'],
 'test':'node --test tests/macro-frustum-garden.test.js (5/5 passing)'}
(sparse/'diagnostic-analysis.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',18)
small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',15)
cols=3;w=640;h=360;gap=10;hh=30;title=40
canvas=Image.new('RGB',(cols*w+gap*(cols+1),2*(h+hh)+gap*3+title),(14,18,24));draw=ImageDraw.Draw(canvas)
draw.text((10,7),'PAPILIO · Fondo real, aislado · misma cámara, luz, sujeto y pose · P arriba, R abajo',font=font,fill='white')
for j,(folder,name,label) in enumerate([(base,'papilio-refine05-raised-combined','Anterior: jardín fuera del frustum'),(dense,'papilio-refine06-background','Denso: 42 plantas'),(sparse,'papilio-refine06-background-subdued','Más distante: 13 plantas')]):
 for row,file in enumerate([folder/'P'/f'{name}.png',folder/'R/frame.png']):
  x=gap+j*(w+gap);y=title+gap+row*(h+hh+gap)
  draw.text((x+3,y+3),('P · ' if row==0 else 'R · ')+label,font=small,fill='white');im=Image.open(file).convert('RGB');assert im.size==(w,h);canvas.paste(im,(x,y+hh))
canvas.save(sparse/'comparison-P-R.jpg',quality=92)
print(json.dumps({'backgroundROI':result['diagnostic']['backgroundROI'],'foreground':result['diagnostic']['nearForegroundBaselineDepthLt12'],'triangles':[result[k]['scene']['triangleCount'] for k in ['renderBaseline','dense','subdued']]},indent=2))
