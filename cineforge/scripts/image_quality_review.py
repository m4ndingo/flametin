#!/usr/bin/env python3
"""Read-only, portable P/R image-quality review; optional reference and baseline.
Metrics locate potential causes; visual approval must be supplied by a reviewer.
"""
import argparse, hashlib, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps, ImageDraw, ImageFont

def metrics(image):
    rgb=np.asarray(image,dtype=np.float64)/255
    luma=rgb@np.array([.2126,.7152,.0722])
    peak=rgb.max(axis=2); low=rgb.min(axis=2)
    sat=np.divide(peak-low,peak,out=np.zeros_like(peak),where=peak>0)
    q=np.percentile(luma,[1,5,50,95,99])
    return {'size':list(image.size),'luma_p1_p5_p50_p95_p99':q.round(5).tolist(),
            'contrast_p95_p5':round(float(q[3]-q[1]),5),
            'dark_fraction':round(float(np.mean(luma<.02)),5),
            'bright_fraction':round(float(np.mean(luma>.98)),5),
            'any_channel_near_white_fraction':round(float(np.mean(peak>=254/255)),5),
            'mean_saturation':round(float(sat.mean()),5),
            'median_saturation':round(float(np.median(sat)),5)}

def crop(im, box):
    if len(box)!=4 or not all(np.isfinite(box)) or not(0<=box[0]<box[2]<=1 and 0<=box[1]<box[3]<=1):
        raise ValueError(f'Invalid normalized ROI: {box}')
    w,h=im.size
    return im.crop((int(np.floor(w*box[0])),int(np.floor(h*box[1])),int(np.ceil(w*box[2])),int(np.ceil(h*box[3]))))

def run(paths,output,regions,pose_note):
    images={k:ImageOps.exif_transpose(Image.open(v)).convert('RGB') for k,v in paths.items()}
    for k in ('P','P0','R0'):
        if k in images and images[k].size!=images['R'].size: raise ValueError('P/R and baseline must use identical native dimensions')
    if ('P0' in images)!=('R0' in images): raise ValueError('Provide both P0 and R0 or neither')
    if not regions: raise ValueError('Name at least one subject/scene ROI')
    all_regions=[{'label':'Full image','box':[0,0,1,1], 'reference_box':[0,0,1,1]}]+regions
    output.mkdir(parents=True,exist_ok=False)
    cols=list(images); font=ImageFont.load_default(); tw,th=300,180
    sheet=Image.new('RGB',(tw*len(cols),28+len(all_regions)*(th+22)),(18,23,29))
    draw=ImageDraw.Draw(sheet)
    for i,k in enumerate(cols):draw.text((i*tw+8,8),k,font=font,fill='white')
    result={'status':'unreviewed','pose_note':pose_note,'reference_geometry_truth':False,
      'sources':{k:{'file':Path(v).name,'sha256':hashlib.sha256(Path(v).read_bytes()).hexdigest(),'size':list(images[k].size)} for k,v in paths.items()},
      'regions':[],'review':{k:{'status':'unreviewed','observation':'','action':''} for k in ('exposure_highlight_rolloff','shadow_legibility','local_contrast_volume','color_identity','material_response','microdetail_edges_noise','P_R_consistency')}}
    for j,r in enumerate(all_regions):
        y=28+j*(th+22); draw.text((8,y+3),r['label'],font=font,fill=(245,203,137))
        d={}
        for i,k in enumerate(cols):
            if k=='F' and 'reference_box' not in r:continue
            im=crop(images[k],r['reference_box'] if k=='F' else r['box'])
            d[k]=metrics(im);thumb=ImageOps.contain(im,(tw-8,th-4))
            sheet.paste(thumb,(i*tw+(tw-thumb.width)//2,y+22+(th-thumb.height)//2))
        result['regions'].append({'label':r['label'],'box':r['box'],'metrics':d})
    result['note']='Display RGB measurements only: not a quality score, physical ground truth or F pixel correspondence. Intentional blacks/highlights are not automatic failures. Inspect actual sources and complete review before approval.'
    sheet.save(output/'quality-sheet.jpg',quality=94)
    (output/'quality-review.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')
    return result

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for x in ('preview','render','regions','output'):p.add_argument('--'+x,type=Path,required=True)
    for x in ('preview-before','render-before','reference'):p.add_argument('--'+x,type=Path)
    p.add_argument('--pose-note',required=True)
    a=p.parse_args()
    paths={k:v for k,v in [('P0',a.preview_before),('R0',a.render_before),('P',a.preview),('R',a.render),('F',a.reference)] if v}
    try:run(paths,a.output,json.loads(a.regions.read_text()),a.pose_note)
    except ValueError as e:p.error(str(e))
    print(a.output/'quality-review.json')
if __name__=='__main__':main()
