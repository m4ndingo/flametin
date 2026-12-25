#!/usr/bin/env python3
"""Read genuine prior/candidate render and AOV files; no generated images.
Fixed camera/geometry allow exact first-hit mask and two half comparisons.
Outputs are measurements, not visual quality points.
"""
from pathlib import Path
import numpy as np
from PIL import Image
import json, hashlib, argparse

ROOT=Path(__file__).absolute().parent.parent
P=ROOT/'proof/research/papilio'
BASE=P/'refine05-raised-combined'
OUT=P/'refine06-light'
Y=np.asarray([.2126,.7152,.0722])

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def arr(d):
    r=json.loads((d/'report.json').read_text())
    w,h=r['resolution']
    a=np.fromfile(d/'aux.bin','<f4').reshape(6,h,w,4)
    g=np.fromfile(d/'guides.bin','<f4').reshape(h,w,4)
    return r,a,g

def stat(v):
    return {'mean':float(v.mean()),'median':float(np.median(v)),'p05':float(np.percentile(v,5)),'p95':float(np.percentile(v,95))}

def diag_stats(a,g,mask):
    return {'hits':int(mask.sum()),'firstHit':{n:stat(a[i,:,:,:3][mask]@Y) for i,n in [(0,'albedo'),(3,'direct'),(4,'indirect'),(5,'remaining')]},'directNonzeroFraction':float(((a[3,:,:,:3][mask]@Y)>1e-6).mean())}

def img_stats(p,masks):
    im=np.asarray(Image.open(p).convert('RGB')).astype(np.float32)/255
    L=im@Y
    # Mask downsampled using nearest neighbors to avoid pretending subpixel identity.
    h,w=im.shape[:2]
    data={}
    for n,mask in masks.items():
        m=np.asarray(Image.fromarray((mask*255).astype(np.uint8)).resize((w,h),Image.Resampling.NEAREST))>0
        data[n]={'lumaCode':stat(L[m]),'anyChannelAtOrAbove250':float((im[m].max(axis=1)>=250/255).mean()),'allChannelsAtOrAbove250':float((im[m].min(axis=1)>=250/255).mean()),'allChannelsAtOrBelow5':float((im[m].max(axis=1)<=5/255).mean())}
    return data

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('candidates',nargs='*',default=['balanced-key','reflector-fill'])
    args=parser.parse_args()
    base_r,base_a,base_g=arr(BASE/'diagnostic')
    xx=np.arange(base_a.shape[2])[None,:]
    kind=base_a[2,:,:,1]==12
    masks={'left kind12':kind&(xx<base_a.shape[2]//2),'right kind12':kind&(xx>=base_a.shape[2]//2),'full frame':np.ones_like(kind,dtype=bool),'all first hits':base_g[:,:,3]>=0}
    out={'method':'Fixed-pose one-sample actual linear radiance AOV on baseline first-hit kind12. Direct luma is not light-transport ground truth, one sample stochastic; exact guide/albedo comparisons check geometry consistency. Display-code luminance, nearest-rescaled masks; thresholded channels indicate possible display saturation, not sensor/physical clipping. No cross-reference pixel registration or automatic quality score.','candidates':{}}
    def collect(name,d,film):
        r,a,g=arr(d/'diagnostic')
        images={'R':d/'R'/'frame.png','P':d/'P'/f'{film}.png'}
        res={'diagReport':str((d/'diagnostic'/'report.json').relative_to(ROOT)),'probes':r['geometryProbe'],'diag':r['diagnostics'],'guideBytesExact':sha(d/'diagnostic'/'guides.bin')==sha(BASE/'diagnostic'/'guides.bin'),'firstHitMaterialCodesExact':bool(np.array_equal(a[2,:,:,1],base_a[2,:,:,1])),'albedoBytesExact':bool(np.array_equal(a[0,:,:,:3],base_a[0,:,:,:3])),'normalAndRoughnessBytesExact':bool(np.array_equal(a[1],base_a[1])),'regions':{n:diag_stats(a,g,m) for n,m in masks.items() if n.endswith('kind12')},'images':{}}
        l=res['regions']['left kind12']['firstHit']['direct']['mean'];rr=res['regions']['right kind12']['firstHit']['direct']['mean']
        res['rightToLeftMeanDirectRatio']=rr/l
        for n,p in images.items():res['images'][n]={'file':str(p.relative_to(ROOT)),'sha256':sha(p),'regions':img_stats(p,masks)}
        if name!='baseline':
          wall={}
          for k in ['R','P','diagnostic']:wall[k]=float((d/f'{k}-wall-seconds.txt').read_text().strip())
          res['wallSeconds']=wall
        report=json.loads((d/'R'/'report.json').read_text())
        res['render']={k:report[k] for k in ['backend','adapter','samples','resolution','scene','geometryProbe','finite_accum','exact_sample_count','accum_sha256']}
        return res
    out['candidates']['baseline']=collect('baseline',BASE,'papilio-refine05-raised-combined')
    for candidate in args.candidates:
       out['candidates'][candidate]=collect(candidate,OUT/candidate,'papilio-refine06-'+candidate)
    (OUT/'analysis.json').write_text(json.dumps(out,indent=2)+'\n')
    print(OUT/'analysis.json')
if __name__=='__main__':main()
