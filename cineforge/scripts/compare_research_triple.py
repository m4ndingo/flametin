#!/usr/bin/env python3
"""Compare captured raster P, verified physical R, frozen reference F with UI metrics."""
import argparse, hashlib, json, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for key in ('preview','render','reference','output'):
        parser.add_argument('--'+key, type=Path, required=True)
    parser.add_argument('--regions', type=Path, help='JSON array of normalized region definitions, P/R/F coordinates independent')
    parser.add_argument('--preset', choices=['grua'])
    parser.add_argument('--aligned', action='store_true', help='Assert three views are semantically comparable; never pixel registration')
    parser.add_argument('--alignment-note', required=True, help='Explain pose, same P/R parameters, reference limitations')
    args=parser.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    paths=dict(P=args.preview,R=args.render,F=args.reference)
    ims={k:ImageOps.exif_transpose(Image.open(p)).convert('RGB') for k,p in paths.items()}
    ratios={k:i.width/i.height for k,i in ims.items()}
    if abs(ratios['P']/ratios['R']-1)>0.015:
        parser.error('P/R aspect mismatch; capture same pose and aspect')
    aligned=args.aligned and abs(ratios['F']/ratios['R']-1)<=0.025
    if args.aligned and not aligned:
        parser.error('Reference aspect not comparable; rerun without --aligned')
    if args.preset=='grua' and (not aligned or abs(ratios['R']-.75)>.015):
        parser.error('GRUA preset for registered portrait t4 only')
    w=min(ims['P'].width,ims['R'].width,ims['F'].width if aligned else 99999)
    h=round(w/ratios['R'])
    metadata={k:dict(file=str(paths[k]),sha256=hashlib.sha256(paths[k].read_bytes()).hexdigest(),originalSize=list(im.size)) for k,im in ims.items()}
    with tempfile.TemporaryDirectory() as tmp:
        sources={}
        for k,im in ims.items():
            dim=(w,h) if k!='F' or aligned else (min(w,im.width),round(min(w,im.width)/ratios[k]))
            rgba=im.resize(dim,Image.Resampling.LANCZOS).convert('RGBA')
            raw=Path(tmp)/f'{k}.rgba';raw.write_bytes(rgba.tobytes())
            sources[k]=dict(raw=str(raw),width=dim[0],height=dim[1]);metadata[k]['analysisSize']=list(dim)
        cfg=dict(sources=sources,aligned=aligned,alignmentNote=args.alignment_note,metadata=metadata,preset=args.preset)
        if args.regions:
            cfg['regions']=json.loads(args.regions.read_text())
        result=subprocess.run(['node',str(Path(__file__).with_suffix('.mjs'))],input=json.dumps(cfg),text=True,capture_output=True,check=True)
        report=json.loads(result.stdout)
    (args.output/'metrics.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    tw=min(640,w);th=round(tw/ratios['R'])
    canvas=Image.new('RGB',(3*tw,th+30),(15,21,30));draw=ImageDraw.Draw(canvas)
    for n,(k,im) in enumerate(ims.items()):
        view=ImageOps.contain(im,(tw,th),Image.Resampling.LANCZOS)
        canvas.paste(view,(n*tw+(tw-view.width)//2,30+(th-view.height)//2))
        draw.text((n*tw+8,8),dict(P='P - Preview raster',R='R - Render físico',F='F - Referencia')[k],fill=(245,235,215))
    canvas.save(args.output/'comparison.jpg',quality=92)
    lines=['# Análisis P/R/F',args.alignment_note,'', '| Región | P mediana | R mediana | F mediana | P−R | R−F |','|---|---:|---:|---:|---:|---:|']
    for a in report['analysis']:
        m=a['metrics'];d=a['deltas'];f=aligned
        lines.append(f"| {a['region']['label']} | {m['P']['lumaMedian']:.1f} | {m['R']['lumaMedian']:.1f} | {m['F']['lumaMedian']:.1f} | {d['PminusR']['lumaMedian']:+.1f} | "+(f"{d['RminusF']['lumaMedian']:+.1f}" if f else '—')+' |')
    lines+=['','## Hipótesis a comprobar (no causas demostradas)']
    for a in report['analysis']:
        lines+=['',f"### {a['region']['label']}"]+[f"- {r['title']}: {r['description']}" for r in a['recommendations']]
    (args.output/'report.md').write_text('\n'.join(lines)+'\n')
    print(args.output/'comparison.jpg')
if __name__=='__main__':main()
