#!/usr/bin/env python3
"""Compare post-only reconstruction outputs from one deterministic sample prefix."""
import argparse,json
from pathlib import Path
import numpy as np
from PIL import Image,ImageFilter,ImageDraw

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('directory',type=Path);p.add_argument('--samples',type=int,nargs='+',default=[8,24,64]);p.add_argument('--roi',type=int,nargs=4,default=None,help='x0 y0 x1 y1 crop');a=p.parse_args()
 d=a.directory;levels=(0.,.5,1.);high=max(a.samples)
 def read(s,v):return np.array(Image.open(d/f'spp-{s}-detail-{v:.1f}.png').convert('RGB')).astype(float)/255
 def hp(v):return v-np.array(Image.fromarray(np.uint8(np.clip(v,0,1)*255)).filter(ImageFilter.GaussianBlur(2))).astype(float)/255
 def rmse(x,y):return float(np.sqrt(np.mean((x-y)**2)))
 ref=read(high,1);ref0=read(high,0);rows=[];h,w=ref.shape[:2];tw=min(w,480);th=round(h*tw/w);o=Image.new('RGB',(3*tw,len(a.samples)*(th+30)),(15,21,30));draw=ImageDraw.Draw(o)
 for j,s in enumerate(a.samples):
  for i,v in enumerate(levels):
   x=read(s,v);r=dict(spp=s,detail=v,rmseVs64Detail=rmse(x,ref),rmseVs64Legacy=rmse(x,ref0),highpassRmse=rmse(hp(x),hp(ref)))
   if a.roi:
    x0,y0,x1,y1=a.roi;roi=np.s_[y0:y1,x0:x1,:];r.update(roiRmsHighpass=float(np.sqrt((hp(x)[roi]**2).mean())),roiHighpassRmse=rmse(hp(x)[roi],hp(ref)[roi]))
   rows.append(r);draw.text((i*tw+8,j*(th+30)+7),f'{s} spp / detalle {v:.1f}',fill='white');o.paste(Image.fromarray(np.uint8(x*255)).resize((tw,th)),(i*tw,j*(th+30)+30))
 (d/'metrics.json').write_text(json.dumps({'reference':f'{high}spp variants same deterministic sample prefix; higher-sample estimates, not ground truth or independent validation','rows':rows},indent=2)+'\n')
 o.save(d/'comparison.jpg',quality=93)
if __name__=='__main__':main()
