#!/usr/bin/env python3
"""Matched-pose sampling diagnostic, not an aesthetic or physical score."""
from __future__ import annotations
import argparse, hashlib, json, math
from pathlib import Path
import numpy as np
from PIL import Image, ImageOps
from visual_review import comparison_sheet

WEIGHTS = np.array([.2126,.7152,.0722],dtype=np.float32)


def load(path):
    with Image.open(path) as source:
        im=ImageOps.exif_transpose(source).convert('RGB')
    rgb=np.asarray(im,dtype=np.float32)/255
    return im,rgb,rgb@WEIGHTS


def neighbors(y,radius=1):
    """Eight/surrounding pixels, exclude center, edge-extend only for metrics."""
    h,w=y.shape
    p=np.pad(y,radius,mode='edge')
    return np.stack([p[i:i+h,j:j+w] for i in range(2*radius+1)
                     for j in range(2*radius+1) if (i,j)!=(radius,radius)])


def stable_mask(ref_luma,rois,contrast):
    h,w=ref_luma.shape
    neigh=neighbors(ref_luma,1)
    lo=np.minimum(neigh.min(0),ref_luma); hi=np.maximum(neigh.max(0),ref_luma)
    auto=(hi-lo<=contrast)
    # No image boundary extrapolation / bright clipped or near-black pixels.
    auto[[0,-1],:]=False;auto[:,[0,-1]]=False
    auto &= (ref_luma>.025)&(ref_luma<.95)
    if not rois:return auto
    region=np.zeros((h,w),dtype=bool)
    for x,y,rw,rh in rois:
        if min(x,y)<0 or min(rw,rh)<1 or x+rw>w or y+rh>h:raise ValueError('ROI outside source pixels')
        region[y:y+rh,x:x+rw]=True
    return auto&region


def surroundings_mask(ref_luma,rois,contrast):
    # A bad bright center in the high-spp reference should not hide a
    # prospective persistent speckle. Mask only the surrounding eight values.
    h,w=ref_luma.shape
    neigh=neighbors(ref_luma,1)
    median=np.median(neigh,axis=0)
    auto=(neigh.max(0)-neigh.min(0)<=contrast)&(median>.025)&(median<.95)
    auto[[0,-1],:]=False;auto[:,[0,-1]]=False
    if not rois:return auto
    region=np.zeros((h,w),dtype=bool)
    for x,y,rw,rh in rois:
        if min(x,y)<0 or min(rw,rh)<1 or x+rw>w or y+rh>h:raise ValueError('ROI outside source pixels')
        region[y:y+rh,x:x+rw]=True
    return auto&region


def distribution(a):
    a=np.asarray(a)
    if a.size==0:return None
    return {'mae':float(np.abs(a).mean()),'rmse':float(np.sqrt(np.square(a).mean())),
            'signed_mean':float(a.mean()),'abs_p50':float(np.percentile(np.abs(a),50)),
            'abs_p90':float(np.percentile(np.abs(a),90)),'abs_p95':float(np.percentile(np.abs(a),95)),
            'abs_p99':float(np.percentile(np.abs(a),99))}


def check_report(path,film,time,spp,size):
    if not path:return None
    r=json.loads(path.read_text())
    actual_time=r.get('time',r.get('time_seconds'))
    if r.get('film')!=film or actual_time is None or abs(float(actual_time)-time)>1e-6 or list(r.get('resolution',[]))!=list(size) or r.get('samples')!=spp:
        raise ValueError(f'Native report {path} does not match declared film,time,resolution,spp')
    return {'path':str(path),'backend':r.get('backend'),'adapter':r.get('adapter'),
            'pack_seconds':r.get('pack_seconds'),'sample_seconds':r.get('sample_seconds'),
            'camera_seed_and_shader_version_not_certified_by_report':True}


def source(path,spp,metadata_path,film,time):
    im,rgb,luma=load(path)
    return {'name':str(path),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),
            'spp_declared':spp,'size_px':list(im.size),
            'native_report':check_report(metadata_path,film,time,spp,im.size)},im,rgb,luma


def diagnose(ref_rgb,ref_luma,stable,surroundings,rgb,luma,min_excess,min_isolation,local_peak_threshold):
    if rgb.shape!=ref_rgb.shape:raise ValueError('Images differ in dimensions; no resize, crop or align permitted for metric comparison')
    err=luma-ref_luma
    # Excess brighter than reference AND own adjacent median, within stable
    # low-gradient reference regions. Isolated bright candidates only, not a
    # proof of stochastic noise or a measure of HDR radiance.
    isolated=luma-np.median(neighbors(luma,1),axis=0)
    outlier=stable&(err>=min_excess)&(isolated>=min_isolation)
    ys,xs=np.where(outlier)
    peak=np.argsort(np.minimum(err[ys,xs],isolated[ys,xs]))[::-1][:20]
    n=int(stable.sum())
    # Persistent bright pinpoints can occur in BOTH low- and higher-spp
    # captures. Count local prominence independently of reference error in
    # reference-defined flat surroundings. Real detail can meet this condition.
    sf=int(surroundings.sum())
    ref_peak=ref_luma-np.median(neighbors(ref_luma,1),axis=0)
    peak_c=surroundings&(isolated>=local_peak_threshold)
    peak_r=surroundings&(ref_peak>=local_peak_threshold)
    return {'all_pixels': {'rgb_display_error':distribution(rgb-ref_rgb),'luma_display_error':distribution(err)},
            'flat_surrounding_local_peak_proxy': {'threshold':local_peak_threshold,'count_of_flat_surroundings':sf,
            'reference_peak_count':int(peak_r.sum()),'candidate_peak_count':int(peak_c.sum()),
            'shared_peak_count':int((peak_r&peak_c).sum()),'candidate_peak_fraction':float(peak_c.sum()/sf) if sf else None,
            'reference_peak_fraction':float(peak_r.sum()/sf) if sf else None,
            'note':'Local bright prominence, not isolated radiance noise; high reference may contain persistent defects and legitimate small highlights.'},
            'stable_area': {'count':n,'fraction_of_frame':n/float(stable.size),
             'rgb_display_error':distribution((rgb-ref_rgb)[stable]),'luma_display_error':distribution(err[stable]),
             'isolated_bright_outliers': {'count':int(outlier.sum()),'fraction_of_stable':float(outlier.sum()/n) if n else None,
              'threshold_reference_excess':min_excess,'threshold_neighbor_median_excess':min_isolation,
              'points_xy': [{'x':int(xs[i]),'y':int(ys[i]),'reference_excess':float(err[ys[i],xs[i]]),
                             'neighbor_median_excess':float(isolated[ys[i],xs[i]])} for i in peak]}}}


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--reference',type=Path,required=True,help='Higher-spp reference, not ground truth.')
    ap.add_argument('--candidate',type=Path,required=True)
    ap.add_argument('--baseline',type=Path)
    for kind in ['reference','candidate','baseline']:
        ap.add_argument(f'--{kind}-spp',type=int,required=(kind!='baseline'))
        ap.add_argument(f'--{kind}-report',type=Path)
    ap.add_argument('--film',required=True)
    ap.add_argument('--time',type=float,required=True)
    ap.add_argument('--seed-note',required=True,help='Sample seed/sequence provenance; e.g. shared deterministic prefix.')
    ap.add_argument('--match-note',required=True,help='Confirm camera, shader and scene state match; list deliberate revision differences.')
    ap.add_argument('--roi',nargs=4,action='append',type=int,metavar=('X','Y','W','H'),default=[])
    ap.add_argument('--stable-contrast',type=float,default=.05)
    ap.add_argument('--firefly-excess',type=float,default=.14)
    ap.add_argument('--firefly-isolation',type=float,default=.10)
    ap.add_argument('--local-peak-threshold',type=float,default=.04,help='Persistent local prominence candidate; not a noise score.')
    ap.add_argument('--temporal-a',type=Path); ap.add_argument('--temporal-b',type=Path)
    ap.add_argument('--temporal-mode',choices=['fixed_pose_independent_seeds','fixed_pose_same_seed','adjacent_moving'])
    ap.add_argument('--temporal-note',default='')
    ap.add_argument('--out',type=Path,required=True)
    a=ap.parse_args()
    if not math.isfinite(a.time) or a.time<0 or a.reference_spp<1 or a.candidate_spp<1:
        ap.error('Invalid time or samples')
    if a.reference_spp < a.candidate_spp or (a.baseline and (not a.baseline_spp or a.baseline_spp>a.reference_spp)):
        ap.error('Reference must have at least the declared candidate/baseline samples')
    if a.baseline is None and (a.baseline_spp or a.baseline_report):ap.error('Baseline metadata requires image')
    if not (0<a.stable_contrast<=1 and 0<a.firefly_excess<=1 and 0<a.firefly_isolation<=1 and 0<a.local_peak_threshold<=1):
        ap.error('Thresholds must be between zero and one')
    temporal_args=[a.temporal_a,a.temporal_b,a.temporal_mode]
    if any(temporal_args) and (not all(temporal_args) or not a.temporal_note):ap.error('Provide both temporal images, mode and note')
    if a.out.exists():ap.error('Choose a fresh output directory')
    ref_data,ref_image,ref_rgb,ref_luma=source(a.reference,a.reference_spp,a.reference_report,a.film,a.time)
    if min(ref_image.size)<3:ap.error('Images must be at least 3x3 pixels')
    stable=stable_mask(ref_luma,a.roi,a.stable_contrast)
    surroundings=surroundings_mask(ref_luma,a.roi,a.stable_contrast)
    items=[('HIGHER SPP REFERENCE',ref_image)]
    results={}
    for role in ['baseline','candidate']:
        path=getattr(a,role)
        if path is None:continue
        info,im,rgb,luma=source(path,getattr(a,role+'_spp'),getattr(a,role+'_report'),a.film,a.time)
        results[role]={'source':info,**diagnose(ref_rgb,ref_luma,stable,surroundings,rgb,luma,a.firefly_excess,a.firefly_isolation,a.local_peak_threshold)}
        items.append((f'{role.upper()} / {info["spp_declared"]} SPP',im))
    temporal=None
    if all(temporal_args):
        _,rgb_a,lum_a=load(a.temporal_a); _,rgb_b,lum_b=load(a.temporal_b)
        if rgb_a.shape!=rgb_b.shape:raise ValueError('Temporal pair dimensions differ')
        temporal={'a':str(a.temporal_a),'b':str(a.temporal_b),'mode':a.temporal_mode,'note':a.temporal_note,
                  'display_rgb_difference':distribution(rgb_b-rgb_a),'display_luma_difference':distribution(lum_b-lum_a),
                  'interpretation':{'fixed_pose_independent_seeds':'Can indicate stochastic variation if scene, camera, tone, resolution and spp are identical; not an absolute error.',
                                    'fixed_pose_same_seed':'Repeatability check only; identical output does not demonstrate convergence.',
                                    'adjacent_moving':'Includes true motion / camera / lighting change; cannot be called a noise measurement.'}[a.temporal_mode]}
    report={'schema_version':1,'film':a.film,'time_seconds':a.time,'seed_provenance_operator_declared':a.seed_note,
            'match_provenance_operator_declared':a.match_note,'reference':ref_data,
            'limitations':['Higher-spp output is a reference, not an unbiased ground truth. Shared seed prefixes can correlate errors and make MAE optimistic.',
                           'Statistics are display-coded RGB/luma in normalized [0,1], not linear HDR radiance or aesthetic score.',
                           'An isolated bright outlier in a low-gradient reference region is a firefly candidate, not proof; legitimate small highlights, aliasing and changed scene can qualify.',
                           'Stable mask is defined by a reference 3x3 local max-min, excludes clipped/near-black and borders, optionally intersects supplied ROI.',
                           'Flat-surrounding local prominence excludes the center from the reference mask to retain potentially persistent point defects. It is not proof of noise and can count true detail.',
                           'A changed shader/geometry/material means errors reflect differences in appearance, not solely sample noise. Inspect images at native resolution.'],
            'stable_area_definition':{'maximum_local_display_luma_range':a.stable_contrast,'roi_xywh':a.roi,'pixel_count':int(stable.sum())},
            'comparisons':results,'temporal_check':temporal,
            'visual_review':{'status':'unreviewed','noise':'unreviewed','aliasing':'unreviewed','geometry':'unreviewed','material':'unreviewed','temporal':'unreviewed','evidence':[]}}
    a.out.mkdir(parents=True)
    comparison_sheet(items).save(a.out/'comparison.png')
    (a.out/'noise-review.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
    print(f'Matched-frame diagnostics: {a.out}')
    for k,r in results.items():
        print(k,'RGB MAE',round(r['all_pixels']['rgb_display_error']['mae'],5),'stable firefly candidates',r['stable_area']['isolated_bright_outliers']['count'])
    print('Inspect images and label real causes. No aesthetic score.')
if __name__=='__main__':main()
