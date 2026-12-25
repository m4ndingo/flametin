#!/usr/bin/env python3
"""Frozen P/R revision study: same-pose A/B, with separately framed reference F.

Reports display-luma statistics at several image scales, not material ground
truth, perceived realism, or reference pixel error. All crops come from the
actual captured images; no generative alteration or image enhancement.
"""
import argparse, hashlib, json
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

def rgb_crop(im, box):
    if len(box)!=4 or not all(np.isfinite(box)) or not (0<=box[0]<box[2]<=1 and 0<=box[1]<box[3]<=1):
        raise ValueError(f'Invalid normalized region {box}')
    w,h=im.size
    x0,y0=int(np.floor(box[0]*w)),int(np.floor(box[1]*h))
    x1,y1=int(np.ceil(box[2]*w)),int(np.ceil(box[3]*h))
    return im.crop((x0,y0,min(w,x1),min(h,y1)))

def luma(im):
    return np.asarray(im,dtype=np.float64) @ np.array([.2126,.7152,.0722])

def scale_stats(y, step):
    h,w=y.shape
    h,w=h//step,w//step
    if min(h,w)<3:
        return None
    d=y[:h*step,:w*step].reshape(h,step,w,step).mean(axis=(1,3))
    # Centered 2x2 gradients: both axes at identical positions.
    dx=(d[:-1,1:]-d[:-1,:-1]+d[1:,1:]-d[1:,:-1])*.5
    dy=(d[1:,:-1]-d[:-1,:-1]+d[1:,1:]-d[:-1,1:])*.5
    e1,e2,c=np.mean(dx*dx),np.mean(dy*dy),np.mean(dx*dy)
    energy=e1+e2
    anisotropy=float(np.hypot(e1-e2,2*c)/energy) if energy>1e-12 else None
    return dict(blockPixels=step, grid=[w,h], gradientRms=round(float(np.sqrt(energy)),5),
                gradientAbsX=round(float(np.mean(abs(dx))),5),
                gradientAbsY=round(float(np.mean(abs(dy))),5),
                orientationConcentration=round(anisotropy,5) if anisotropy is not None else None)

def image_stats(im):
    y=luma(im)
    return dict(size=list(im.size),median=round(float(np.median(y)),4),
                contrastP90P10=round(float(np.percentile(y,90)-np.percentile(y,10)),4),
                darkPct=round(float(np.mean(y<=5)*100),4),
                brightPct=round(float(np.mean(y>=250)*100),4),
                scales=[v for s in (1,2,4,8,16) if (v:=scale_stats(y,s)) is not None])

def same_pose_delta(a,b):
    if a.size!=b.size:
        raise ValueError('A/B same-pose crops require identical resolution')
    x=np.asarray(a,dtype=np.int16); y=np.asarray(b,dtype=np.int16)
    d=np.abs(x-y)
    return dict(changedPixels=int(np.count_nonzero(np.any(d,axis=2))),
                pixels=int(x.shape[0]*x.shape[1]),
                maxChannelDelta=int(d.max()),meanAbsChannelDelta=round(float(d.mean()),5))

def load_diagnostic(directory):
    report=json.loads((directory/'report.json').read_text())
    if report.get('samples')!=1 or not report.get('diagnostics',{}).get('finite',False):
        raise ValueError(f'{directory}: expected finite 1-spp native diagnostic')
    w,h=report['resolution']; n=w*h
    def load(name, count):
        raw=(directory/name).read_bytes()
        if len(raw)!=count*4:
            raise ValueError(f'Bad diagnostic buffer length: {name}')
        a=np.frombuffer(raw,dtype='<f4')
        if not np.isfinite(a).all():
            raise ValueError(f'Non-finite diagnostic values: {name}')
        return a,hashlib.sha256(raw).hexdigest()
    g,gh=load('guides.bin',n*4);a,ah=load('aux.bin',n*24);l,lh=load('radiance.bin',n*4)
    if report['diagnostics'].get('auxSha256')!=ah or report.get('accum_sha256')!=lh:
        raise ValueError(f'{directory}: raw buffers do not match report hashes')
    if np.min(a.reshape(6,h,w,4)[2,:,:,2:])<0 or np.min(a.reshape(6,h,w,4)[3,:,:,3])<0:
        raise ValueError('Invalid native traversal counters')
    return dict(width=w,height=h,guides=g.reshape(h,w,4),aux=a.reshape(6,h,w,4),lit=l.reshape(h,w,4),
                metadata=dict(directory=str(directory),resolution=[w,h],frameTime=report.get('time'),film=report.get('film'),
                              traversal=report.get('traversalDetail'),sha256={'guides':gh,'aux':ah,'lit':lh}))

def regional_diagnostic(diag,box):
    w,h=diag['width'],diag['height']
    x0,y0=int(np.floor(box[0]*w)),int(np.floor(box[1]*h))
    x1,y1=int(np.ceil(box[2]*w)),int(np.ceil(box[3]*h))
    g=diag['guides'][y0:y1,x0:x1,:]
    a=diag['aux'][:,y0:y1,x0:x1,:]
    lit=diag['lit'][y0:y1,x0:x1,:3]
    hit=g[:,:,3]>0
    f=lambda values:dict(median=round(float(np.median(values)),5),p95=round(float(np.percentile(values,95)),5),mean=round(float(np.mean(values)),5)) if values.size else None
    lum=lambda values:values @ np.array([.2126,.7152,.0722])
    kinds,counts=np.unique(a[2,:,:,1][hit],return_counts=True)
    normal=a[1,:,:,:3].astype(np.float64);k=a[2,:,:,1]
    normal_length=np.linalg.norm(normal,axis=2)
    valid=hit&(normal_length>1e-8)
    normal/=np.maximum(normal_length[:,:,None],1e-8)
    angles=[]
    for p0,p1,h0,h1,k0,k1 in [(normal[:,:-1],normal[:,1:],valid[:,:-1],valid[:,1:],k[:,:-1],k[:,1:]),
                               (normal[:-1],normal[1:],valid[:-1],valid[1:],k[:-1],k[1:])]:
        mask=h0&h1&(k0==k1)
        cosine=np.clip(np.sum(p0[mask]*p1[mask],axis=1),-1,1)
        angles.append(np.degrees(np.arccos(cosine)))
    variation=np.concatenate(angles)
    return dict(pixels=int(hit.size),hitPixels=int(hit.sum()),hitPct=round(float(hit.mean()*100),5),
                depth=f(g[:,:,3][hit]),metallic=f(a[2,:,:,0][hit]),roughness=f(a[1,:,:,3][hit]),
                albedoLuminance=f(lum(a[0,:,:,:3])[hit]),materialKinds={str(int(k)):int(n) for k,n in zip(kinds,counts)},
                radianceLuminance={name:f(lum(arr)) for name,arr in [('lit',lit),('direct',a[3,:,:,:3]),('indirect',a[4,:,:,:3]),('remaining',a[5,:,:,:3])]},
                normalAngleSameMaterialNeighborsDegrees=f(variation),primaryDirectSpecular=f(a[5,:,:,3]),rays=f(a[2,:,:,2]),triangles=f(a[2,:,:,3]),nodes=f(a[3,:,:,3]),
                bvhWork=f(a[2,:,:,3]+a[3,:,:,3]),
                radianceClosureMaxAbs=float(np.max(np.abs(a[3,:,:,:3]+a[4,:,:,:3]+a[5,:,:,:3]-lit))))

def main():
    p=argparse.ArgumentParser(description=__doc__)
    for key in ('preview-before','preview-after','render-before','render-after','reference','regions','output'):
        p.add_argument('--'+key,type=Path,required=True)
    p.add_argument('--diagnostic-before',type=Path);p.add_argument('--diagnostic-after',type=Path)
    p.add_argument('--pose-note',required=True,help='Explain frozen camera/seed/settings, F framing and changed variable')
    args=p.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    paths={'P0':args.preview_before,'P1':args.preview_after,'R0':args.render_before,'R1':args.render_after,'F':args.reference}
    with_images={k:ImageOps.exif_transpose(Image.open(v)).convert('RGB') for k,v in paths.items()}
    for k0,k1 in [('P0','P1'),('R0','R1')]:
        if with_images[k0].size!=with_images[k1].size:
            p.error(f'{k0}/{k1} must have identical native size')
    w,h=with_images['R0'].size
    if abs(with_images['P0'].width/with_images['P0'].height/(w/h)-1)>.015:
        p.error('P/R aspect mismatch')
    metadata={k:dict(file=str(paths[k]),sha256=hashlib.sha256(paths[k].read_bytes()).hexdigest(),
                     nativeSize=list(i.size)) for k,i in with_images.items()}
    # Reference-only resize to matching global image width; preserves F aspect.
    # P normalization applies solely to scale metrics, not raw A/B differences.
    comparable={k:(i if i.width==w else i.resize((w,round(i.height*w/i.width)),Image.Resampling.LANCZOS)) for k,i in with_images.items()}
    regions=json.loads(args.regions.read_text())
    if bool(args.diagnostic_before)!=bool(args.diagnostic_after):
        p.error('Both diagnostic directories are required for an A/B comparison')
    diagnostics=None
    if args.diagnostic_before:
        diagnostics={k:load_diagnostic(d) for k,d in [('R0',args.diagnostic_before),('R1',args.diagnostic_after)]}
        d0,d1=diagnostics.values()
        if (d0['width'],d0['height'],d0['metadata']['frameTime'],d0['metadata']['traversal'])!=(d1['width'],d1['height'],d1['metadata']['frameTime'],d1['metadata']['traversal']):
            p.error('Native A/B diagnostic resolution, time or traversal mismatch')
    rows=[]; thumbs=[]
    for region in regions:
        crops={k:rgb_crop(i,region[k[0]]) for k,i in comparable.items()}
        original={k:rgb_crop(i,region[k[0]]) for k,i in with_images.items()}
        rows.append(dict(region=region,displayMetrics={k:image_stats(c) for k,c in crops.items()},
                         samePoseDelta={'P':same_pose_delta(original['P0'],original['P1']),
                                        'R':same_pose_delta(original['R0'],original['R1'])}))
        if diagnostics:
            rows[-1]['physicalDiagnostic']={k:regional_diagnostic(d,region['R']) for k,d in diagnostics.items()}
        thumbs.append(crops)
    # Native crops are displayed enlarged only in the contact sheet if needed.
    tw,th,label,header=320,180,28,44
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',14)
    sheet=Image.new('RGB',(5*tw,len(rows)*(th+label)+header),(13,19,26)); draw=ImageDraw.Draw(sheet)
    for n,k in enumerate(paths):draw.text((n*tw+8,12),{'P0':'P · anterior','P1':'P · revisión','R0':'R · anterior','R1':'R · revisión','F':'F · referencia (no registrada)'}[k],font=font,fill='white')
    for j,(row,crops) in enumerate(zip(rows,thumbs)):
        top=header+j*(th+label)
        draw.text((8,top+5),row['region']['label'],font=font,fill=(245,203,137))
        for n,k in enumerate(paths):
            i=ImageOps.contain(crops[k],(tw-8,th-6),Image.Resampling.LANCZOS)
            sheet.paste(i,(n*tw+(tw-i.width)//2,top+label+(th-i.height)//2))
    sheet.save(args.output/'regions.jpg',quality=93)
    report=dict(version=1,poseNote=args.pose_note,referenceRegistered=False,analysisWidth=w,
                method='Display RGB luma. Block-averaged gradient energy and orientation concentration are descriptors of visible variation, not shape/material/quality. F has independent semantic ROIs; no F pixel error. A/B per-source pixel differences use native resolution. Noise, lighting and edges affect all metrics. Crops may be enlarged only for contact display.',
                sources=metadata,regions=rows)
    if diagnostics:
        report['physicalDiagnostic']={'method':'Real one-sample GPU readback, not final 24-spp image. R only. P is raster display, F has no ground-truth AOV. Work counters are actual node/triangle/ray tests, not timing. Radiance before display tone map. Normal-angle statistics describe shading normals of adjacent primary hits with the same material kind, not necessarily geometry normals or the same object.',
                                      'sources':{k:d['metadata'] for k,d in diagnostics.items()}}
    (args.output/'metrics.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    print(args.output/'regions.jpg')
if __name__=='__main__':main()
