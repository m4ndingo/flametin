#!/usr/bin/env python3
"""Compare several raster captures against one unchanged, verified physical frame.
A P-only experiment: pose, camera, geometry, material, and R are held fixed.
F is a visual target, not a physical buffer. The RGB comparison is not a quality score.
"""
import argparse, json, subprocess, sys
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--variant', action='append', nargs=2, metavar=('LABEL','PREVIEW'), required=True)
    for k in ('render','reference','output'):
        parser.add_argument('--'+k, type=Path, required=True)
    parser.add_argument('--regions', type=Path)
    parser.add_argument('--aligned',action='store_true')
    parser.add_argument('--alignment-note',required=True)
    args=parser.parse_args()
    if len(args.variant)<2: parser.error('At least two variants needed: control then candidates')
    args.output.mkdir(parents=True,exist_ok=True)
    records=[]
    for i,(label,preview) in enumerate(args.variant):
        output=args.output/f'variant-{i}'
        cmd=[sys.executable,str(Path(__file__).with_name('compare_research_triple.py')),
             '--preview',preview,'--render',str(args.render),'--reference',str(args.reference),
             '--output',str(output),'--alignment-note',args.alignment_note]
        if args.regions: cmd+=['--regions',str(args.regions)]
        if args.aligned: cmd+=['--aligned']
        subprocess.run(cmd,check=True)
        record=json.loads((output/'metrics.json').read_text())
        record['variant']=label
        records.append(record)
    assert all(r['sources']['R']['sha256']==records[0]['sources']['R']['sha256'] for r in records)
    regional=[]
    for i,control in enumerate(records[0]['analysis']):
        item={'region':control['region'],'deltas':[]}
        for r in records:
            a=r['analysis'][i]
            if a['region']!=control['region']: raise ValueError('Region mismatch')
            m=a['metrics']
            item['deltas'].append({'variant':r['variant'],'PminusR':a['deltas']['PminusR'],
                                  'meanRgbAbsoluteDifference':sum(abs(p-q) for p,q in zip(m['P']['meanRgb'],m['R']['meanRgb']))/3})
        regional.append(item)
    report={'version':1,'kind':'preview-variants','method':'Display RGB only; comparison of constant R against P-only variants. Region means/medians are descriptive, not photorealism scores.',
            'alignmentNote':args.alignment_note,'referenceAligned':args.aligned,
            'variants':records,'regional':regional}
    (args.output/'metrics.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    images=[(label,Path(path)) for label,path in args.variant]+[('R - Render físico (fijo)',args.render),('F - Referencia visual',args.reference)]
    ref=Image.open(args.render);w=min(ref.width,640);h=round(w*ref.height/ref.width);cols=2;rh=h+26
    canvas=Image.new('RGB',(cols*w,((len(images)+cols-1)//cols)*rh),(15,21,30));draw=ImageDraw.Draw(canvas)
    for i,(label,path) in enumerate(images):
        x=i%cols*w;y=i//cols*rh
        im=ImageOps.contain(ImageOps.exif_transpose(Image.open(path)).convert('RGB'),(w,h),Image.Resampling.LANCZOS)
        canvas.paste(im,(x+(w-im.width)//2,y+26+(h-im.height)//2))
        draw.text((x+8,y+7),label,fill=(245,235,215))
    canvas.save(args.output/'comparison.jpg',quality=92)
    for item in regional:
        print(item['region']['label'],[(d['variant'],round(d['PminusR']['lumaMedian'],1),round(d['meanRgbAbsoluteDifference'],1)) for d in item['deltas']])
if __name__=='__main__': main()
