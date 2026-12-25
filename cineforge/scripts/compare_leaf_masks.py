"""Audit P-only leaf surface/reflection/transmission; never register F pixels."""
import argparse,json,hashlib
from pathlib import Path
import numpy as np
from PIL import Image,ImageFilter
p=argparse.ArgumentParser(description=__doc__)
for k in ('base','surface','reflect','thin','render','output'):p.add_argument('--'+k,type=Path,required=True)
a=p.parse_args();paths={k:getattr(a,k) for k in ('base','surface','reflect','thin','render')};ims={k:np.asarray(Image.open(v).convert('RGB')).astype('float64') for k,v in paths.items()};assert len({x.shape for x in ims.values()})==1
vec=np.array([.2126,.7152,.0722]);R=ims['render'];ry=R@vec
sm=np.any(ims['surface']!=ims['base'],axis=-1);rm=np.any(ims['reflect']!=ims['surface'],axis=-1);tm=np.any(ims['thin']!=ims['reflect'],axis=-1);mask=sm|rm|tm;interior=np.asarray(Image.fromarray(mask.astype('uint8')*255).filter(ImageFilter.MinFilter(3)))>0
overlap=int((rm&tm).sum())
if overlap==0:ims['transmit_only_derived']=np.where(tm[:,:,None],ims['thin'],ims['surface'])
scopes={'union':mask,'interior':interior,'reflection':rm,'transmission':tm,'whole':np.ones_like(mask)}
report={'method':'Identical frames, visible changed raster mask; 3x3 minimum erosion; RGB display-space MAE vs same R. Ray/raster pixel-edge coverage differs; not physical reflectance or score. F excluded from mask (not registered).','sources':{k:{'file':str(v),'sha256':hashlib.sha256(v.read_bytes()).hexdigest()} for k,v in paths.items()},'maskCounts':{'surface':int(sm.sum()),'reflection':int(rm.sum()),'transmission':int(tm.sum()),'overlap':overlap,'union':int(mask.sum()),'interior':int(interior.sum())},'metrics':{}}
for label,m in scopes.items():
 if not m.any():continue
 rec={'pixels':int(m.sum()),'R_lumaMedian':float(np.median(ry[m])),'P':{}}
 for k,img in ims.items():
  if k=='render':continue
  y=img@vec;rec['P'][k]={'lumaMedian':float(np.median(y[m])),'lumaMAE':float(np.abs(y[m]-ry[m]).mean()),'rgbMAE':float(np.abs(img[m]-R[m]).mean())}
 report['metrics'][label]=rec
s=json.dumps(report,indent=2);a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(s+'\n');print(s)
