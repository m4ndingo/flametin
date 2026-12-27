#!/usr/bin/env python3
"""Actual candidate WGSL compile/dispatch + retained present. Synthetic HDR
post coupon, no trace or browser. Reports adapter, software timings only.
Scope: synthetic HDR post gate, including legacy OFF and candidate ON. No hardware or scene-quality guarantee.
"""
import argparse,hashlib,json,math,os,pathlib,subprocess,tempfile,time,statistics
import numpy as np
import wgpu
ROOT=pathlib.Path(__file__).resolve().parents[1]
RADII=[.25,1.0,1.35,3.0]; WIDTH=137; HEIGHT=139; THRESHOLD=1.05; EXPOSURE=1.25; INTENSITY=.3
SCRIPT=r'''import fs from 'node:fs'; import path from 'node:path';
import {denseBloomComputeWGSL,denseBloomPresentWGSL,packDenseBloom,denseBloomDispatch} from './src/bloom-gaussian.js';
import {presentWGSL} from './src/webgpu-post.js';import {packGpuParams} from './src/webgpu-renderer.js';
const dir=process.argv[1];const [w,h]=process.argv.slice(2,4).map(Number);const r=Number(process.argv[4]);
function write(name,value){fs.writeFileSync(path.join(dir,name),typeof value==='string'?value:Buffer.from(value.buffer,value.byteOffset,value.byteLength));}
const frame={objects:[],camera:{eye:[0,1,3],target:[0,0,0]},environment:{bloom:{intensity:.3,threshold:1.05,radius:r,kernel:'gaussian'},exposure:1.25}};
const p=packGpuParams(frame,w,h,0),b=packDenseBloom(frame.environment.bloom,w,h,p.f32[41]);const off=packGpuParams({...frame,environment:{bloom:{intensity:0,threshold:1.05,radius:r,kernel:'gaussian'},exposure:1.25}},w,h,0);
const stockOff=packGpuParams({...frame,environment:{bloom:{intensity:0,threshold:1.05,radius:r},exposure:1.25}},w,h,0);
write('H.wgsl',denseBloomComputeWGSL('horizontal'));write('V.wgsl',denseBloomComputeWGSL('vertical'));write('present-old.wgsl',presentWGSL);write('present-new.wgsl',denseBloomPresentWGSL(presentWGSL));write('dense.bin',b.f32);write('params.bin',p.f32);write('off.bin',off.postF32);write('on.bin',p.postF32);write('stock-off.bin',stockOff.postF32);write('stock-off-trace.bin',stockOff.f32);write('off-trace.bin',off.f32);write('dispatch.json',JSON.stringify({H:denseBloomDispatch(w,h,'horizontal'),V:denseBloomDispatch(w,h,'vertical'),support:b.support,sigma:b.sigma,extraBytes:b.extraBytes}));'''
def sha(data):return hashlib.sha256(data).hexdigest()
def pack(tmp,w,h,r):
 subprocess.run(['node','--input-type=module','-e',SCRIPT,str(tmp),str(w),str(h),str(r)],cwd=ROOT,check=True,stdout=subprocess.DEVNULL)
 return {p.name:p.read_bytes() for p in tmp.iterdir() if p.is_file()}
def bright_oracle(src,exposure=EXPOSURE,threshold=THRESHOLD):
 n=src[:,:,3].astype(np.float64);rgb=src[:,:,:3].astype(np.float64)
 valid=np.isfinite(n)&(n>=1)&(n<=1e9)&np.isfinite(rgb).all(axis=2)
 with np.errstate(divide='ignore',invalid='ignore'):
  c=rgb/np.where(valid,n,1)[:,:,None]
  valid &= ((c>=0)&(c<=1e6)).all(axis=2)
  c=np.where(valid[:,:,None],np.clip(c,0,64),0)*np.float32(exposure)
  peak=c.max(axis=2);knee=float(np.float32(threshold))*.35;soft=np.clip(peak-float(np.float32(threshold))+knee,0,2*knee)
  fraction=np.maximum(peak-float(np.float32(threshold)),soft**2/max(4*knee,1e-5))/np.maximum(peak,1e-5)
  return np.maximum(c*fraction[:,:,None],0)
def weights_oracle(radius):
 sigma=4.5/math.sqrt(.48)*radius;support=math.ceil(3*sigma);x=np.arange(-support,support+1,dtype=np.float64)
 w=np.exp(-x*x/(2*sigma*sigma));return w/w.sum(),support
def convolve_oracle(bright,radius):
 k,s=weights_oracle(radius);h,w,_=bright.shape;ph=np.pad(bright,((0,0),(s,s),(0,0)));out=np.zeros_like(bright)
 for i,weight in enumerate(k):out+=ph[:,i:i+w,:]*weight
 pv=np.pad(out,((s,s),(0,0),(0,0)));res=np.zeros_like(bright)
 for i,weight in enumerate(k):res+=pv[i:i+h,:,:]*weight
 return out,res
class Native:
 def __init__(self,device,packs,w,h):
  self.device=device;self.w=w;self.h=h;self.dispatch=json.loads(packs['dispatch.json']);self.native_ms=[];self.packs=packs
  S=wgpu.BufferUsage.STORAGE;COPY=wgpu.BufferUsage.COPY_DST;READ=wgpu.BufferUsage.COPY_SRC;U=wgpu.BufferUsage.UNIFORM
  self.pipes={};self.shaderHashes={}
  for axis in ['H','V']:
   data=packs[axis+'.wgsl'];self.shaderHashes[axis]=sha(data);m=device.create_shader_module(code=data.decode());self.pipes[axis]=device.create_compute_pipeline(layout='auto',compute={'module':m,'entry_point':'main'})
  self.present={}
  for v in ['old','new']:
   data=packs['present-'+v+'.wgsl'];self.shaderHashes['present-'+v]=sha(data);m=device.create_shader_module(code=data.decode());self.present[v]=device.create_render_pipeline(layout='auto',vertex={'module':m,'entry_point':'vertex','buffers':[]},fragment={'module':m,'entry_point':'fragment','targets':[{'format':'rgba8unorm'}]},primitive={'topology':'triangle-list'})
  def b(data,usage):return device.create_buffer_with_data(data=data,usage=usage)
  def allocated(usage):return device.create_buffer(size=w*h*16,usage=usage)
  self.uniform=b(packs['dense.bin'],U|COPY);self.params=b(packs['params.bin'],U|COPY);self.grade=b(packs['off.bin'],U|COPY)
  self.acc=allocated(S|COPY|READ);self.horiz=allocated(S|COPY|READ);self.vert=allocated(S|COPY|READ);self.ref=allocated(S|COPY|READ)
  g=np.zeros((h,w,4),np.float32);g[:,:,:3]=[0,1,0];g[:,:,3]=-1;aux=np.zeros_like(g)
  self.guides=b(g,S|COPY);self.aux=b(aux,S|COPY)
  self.groups={'H':self.bg(self.pipes['H'],[self.uniform,self.acc,self.horiz]),'V':self.bg(self.pipes['V'],[self.uniform,self.horiz,self.vert]),'old':self.bg(self.present['old'],[self.params,self.acc,self.guides,self.aux,self.grade]),'new':self.bg(self.present['new'],[self.params,self.acc,self.guides,self.aux,self.grade,self.vert]),'ref':self.bg(self.present['new'],[self.params,self.acc,self.guides,self.aux,self.grade,self.ref])}
  self.tex=device.create_texture(size=(w,h,1),format='rgba8unorm',usage=wgpu.TextureUsage.RENDER_ATTACHMENT|wgpu.TextureUsage.COPY_SRC)
 def bg(self,p,bufs):return self.device.create_bind_group(layout=p.get_bind_group_layout(0),entries=[{'binding':i,'resource':{'buffer':x}} for i,x in enumerate(bufs)])
 def update_packs(self,packs):
  assert all(sha(packs[x+'.wgsl'])==self.shaderHashes[x] for x in ['H','V','present-old','present-new'])
  self.packs=packs;self.dispatch=json.loads(packs['dispatch.json']);self.device.queue.write_buffer(self.uniform,0,packs['dense.bin']);self.device.queue.write_buffer(self.params,0,packs['params.bin'])
 def upload(self,src):self.device.queue.write_buffer(self.acc,0,src)
 def encode_dense(self,enc):
  for axis in ['H','V']:
   p=enc.begin_compute_pass();p.set_pipeline(self.pipes[axis]);p.set_bind_group(0,self.groups[axis]);p.dispatch_workgroups(*self.dispatch[axis]);p.end()
 def dense(self,src,read=True):
  self.upload(src);start=time.perf_counter();enc=self.device.create_command_encoder();self.encode_dense(enc);self.device.queue.submit([enc.finish()]);self.device.queue.on_submitted_work_done_sync();ms=(time.perf_counter()-start)*1000;self.native_ms.append(ms)
  if not read:return ms
  result=np.frombuffer(self.device.queue.read_buffer(self.vert),dtype=np.float32).reshape(self.h,self.w,4).copy();h=np.frombuffer(self.device.queue.read_buffer(self.horiz),dtype=np.float32).reshape(self.h,self.w,4).copy()
  acc=bytes(self.device.queue.read_buffer(self.acc));assert acc==src.tobytes(),'accumulation mutated by post';return h,result,ms
 def render(self,mode,grade,reference=None,read=True,dense=False):
  self.device.queue.write_buffer(self.grade,0,self.packs[grade+'.bin']);v='old' if mode=='old' else 'new'
  if reference is not None:self.device.queue.write_buffer(self.ref,0,reference)
  start=time.perf_counter();enc=self.device.create_command_encoder()
  if dense:self.encode_dense(enc)
  rp=enc.begin_render_pass(color_attachments=[{'view':self.tex.create_view(),'load_op':'clear','store_op':'store','clear_value':(0,0,0,1)}]);rp.set_pipeline(self.present[v]);rp.set_bind_group(0,self.groups[mode]);rp.draw(3);rp.end();self.device.queue.submit([enc.finish()]);self.device.queue.on_submitted_work_done_sync();ms=(time.perf_counter()-start)*1000
  if not read:return ms
  result=np.frombuffer(self.device.queue.read_texture({'texture':self.tex},{'bytes_per_row':self.w*4,'rows_per_image':self.h},(self.w,self.h,1)),dtype=np.uint8).reshape(self.h,self.w,4).copy();return result,ms
 def close(self):
  for b in [self.uniform,self.params,self.grade,self.acc,self.horiz,self.vert,self.ref,self.guides,self.aux]:b.destroy()
  self.tex.destroy()
def src_field(w=WIDTH,h=HEIGHT):
 a=np.zeros((h,w,4),np.float32);a[:,:,3]=4;return a
def put(src,x,y,rgb=(8,.5,2),n=4):src[y,x,:3]=np.array(rgb,dtype=np.float32)*n;src[y,x,3]=n

def compare(native,src,radius,label):
 h,v,ms=native.dense(src);b=bright_oracle(src);oh,ov=convolve_oracle(b,radius)
 assert np.isfinite(v).all() and np.isfinite(h).all() and np.all(v[:,:,3]==0) and np.all(h[:,:,3]==0),label+' finite alpha'
 maxh=float(np.max(np.abs(h[:,:,:3]-oh)));maxv=float(np.max(np.abs(v[:,:,:3]-ov)))
 assert max(maxh,maxv)<=3e-5,(label,maxh,maxv)
 mask=ov[:,:,0]>0;holes=int(np.sum(mask & (v[:,:,0]<=0)));outside=int(np.sum(~mask&(v[:,:,0]!=0)))
 assert holes==outside==0,(label,holes,outside)
 actual=v[:,:,:3].sum(axis=(0,1),dtype=np.float64);expected=ov.sum(axis=(0,1));raw=b.sum(axis=(0,1));err=float(np.max(np.abs(actual-expected)/np.maximum(expected,1e-9)))
 assert err<=2e-5,(label,err)
 row={'name':label,'radius':radius,'width':native.w,'height':native.h,'maxHorizontal':maxh,'maxVertical':maxv,'expectedEnergy':expected.tolist(),'actualEnergy':actual.tolist(),'sourceExcess':raw.tolist(),'relativeEnergyError':err,'supportNonzero':int(mask.sum()),'holes':holes,'outside':outside,'computeMs':ms,'rawHash':sha(v.tobytes())}
 return v,row,ov

def moment(v,x,y,perp):
 yy,xx=np.indices(v.shape[:2]);return float(np.sum(v[:,:,0]*((xx-x)*perp[0]+(yy-y)*perp[1])**2,dtype=np.float64)/v[:,:,0].sum(dtype=np.float64))
def median(a):return statistics.median(a)
def mad(a):m=median(a);return median([abs(x-m) for x in a])

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',required=True,type=pathlib.Path);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 result={'schemaVersion':1,'radii':RADII,'cases':[],'phaseParity':[],'lineParity':[],'present':{},'performance':{},'caveat':'Synthetic post only; no native scene trace, browser, physical GPU, quality claim or P parity.'}
 adapter=wgpu.gpu.request_adapter_sync(power_preference='high-performance');device=adapter.request_device_sync();result['adapter']=dict(adapter.info);result['wgpuVersion']=wgpu.__version__;print('Adapter',result['adapter'],flush=True)
 try:
  with tempfile.TemporaryDirectory() as work:
   tmp=pathlib.Path(work);packs=pack(tmp,WIDTH,HEIGHT,RADII[0]);native=Native(device,packs,WIDTH,HEIGHT);transpose=Native(device,pack(tmp,HEIGHT,WIDTH,RADII[0]),HEIGHT,WIDTH)
   result['shaderHashes']=native.shaderHashes
   lastMoment=-1
   for r in RADII:
    packs=pack(tmp,WIDTH,HEIGHT,r);native.update_packs(packs);transpose.update_packs(pack(tmp,HEIGHT,WIDTH,r));support=native.dispatch['support'];cx=WIDTH//2-2;cy=HEIGHT//2-2;ref=None;worst=0;worstMirror=0;worstRot=0;worstSum=0
    for dy in range(4):
     for dx in range(4):
      src=src_field();x=cx+dx;y=cy+dy;put(src,x,y)
      v,row,ov=compare(native,src,r,f'impulse-phase-{dx}-{dy}');result['cases'].append(row)
      crop=v[y-support:y+support+1,x-support:x+support+1,:3];assert crop.shape==(2*support+1,2*support+1,3)
      if ref is None:ref=crop.copy()
      worst=max(worst,float(np.max(np.abs(crop-ref))));worstMirror=max(worstMirror,float(np.max(np.abs(crop-crop[::-1]))));worstRot=max(worstRot,float(np.max(np.abs(crop-np.rot90(crop)))))
      worstSum=max(worstSum,float(np.max(np.abs(np.array(row['actualEnergy'])-row['sourceExcess'])/np.maximum(row['sourceExcess'],1e-9))))
      assert row['supportNonzero']==(2*support+1)**2,(r,row['supportNonzero'])
    spread=moment(v,x,y,(1,0))+moment(v,x,y,(0,1));assert spread>lastMoment;lastMoment=spread
    assert max(worst,worstMirror,worstRot)<=3e-5 and worstSum<=2e-5
    result['phaseParity'].append({'radius':r,'support':support,'maxShiftError':worst,'mirrorMax':worstMirror,'rotationMax':worstRot,'relativeInteriorEnergyError':worstSum,'secondMoment':spread,'denseSupport':(2*support+1)**2})
    src=src_field();cx=WIDTH//2;cy=HEIGHT//2
    for k in range(-6,7):put(src,cx+k,cy)
    horiz,row,ov=compare(native,src,r,'horizontal-line');result['cases'].append(row)
    vert,row,_=compare(transpose,src.transpose(1,0,2).copy(),r,'vertical-transposed-line');result['cases'].append(row)
    lineErr=float(np.max(np.abs(horiz-vert.transpose(1,0,2))));assert lineErr<=3e-5
    diag=src_field()
    for k in range(-6,7):put(diag,cx+k,cy+k)
    d,row,_=compare(native,diag,r,'diagonal-line');result['cases'].append(row)
    ma=moment(horiz,cx,cy,(0,1));mb=moment(d,cx,cy,(-math.sqrt(.5),math.sqrt(.5)));assert abs(ma-mb)/ma<=2e-5
    result['lineParity'].append({'radius':r,'transposeMax':lineErr,'horizontalPerpendicularMoment':ma,'diagonalPerpendicularMoment':mb,'relativeMomentError':abs(ma-mb)/ma})
    src=src_field();put(src,0,0);v,row,_=compare(native,src,r,'corner-cropped');result['cases'].append(row);weights,_=weights_oracle(r);fraction=float(weights[support:].sum()**2);assert abs(row['actualEnergy'][0]/row['sourceExcess'][0]-fraction)<=2e-5;assert v[-1,-1,0]==0
    src=src_field();src[:,:,:3]=np.array([2,.5,1],np.float32)*4;v,row,_=compare(native,src,r,'constant');result['cases'].append(row);bright=bright_oracle(src);assert np.max(np.abs(v[support:-support,support:-support,:3]-bright[support:-support,support:-support,:3]))<=3e-5
    print('Radius',r,'phases 16, lines/transpose/corner/constant PASS, support',support,'max shift',worst,flush=True)
   # Exposure, threshold and chromatic soft-knee/invalid input cases on a
   # single realistic radius; relative values at separated sites.
   r=1.35;packs=pack(tmp,WIDTH,HEIGHT,r);native.update_packs(packs);s=native.dispatch['support']
   src=src_field();put(src,68,69,(3,.75,1.5),n=7);src[0,0]=[np.nan,1,1,4];src[0,1]=[np.inf,0,0,4];src[0,2]=[-1,0,0,4];src[0,3]=[1,2,3,np.nan];src[0,4]=[0,0,0,0];src[0,5]=[1e8,1,1,4]
   v,row,_=compare(native,src,r,'invalid-and-hue');result['cases'].append(row);assert np.all(v[:s+1,:s+1,:3]==0);approxHue=abs(row['actualEnergy'][1]/row['actualEnergy'][0]-.25);assert approxHue<=2e-5
   for x in [.2,.55,.7,.84,1,2,8]:
    src=src_field();put(src,68,69,(x,x/2,x/4));v,row,_=compare(native,src,r,'threshold-intensity-'+str(x));result['cases'].append(row)
   E=[c['actualEnergy'][0] for c in result['cases'] if c['name'].startswith('threshold-intensity-')];assert E[0]==0 and all(y>=x for x,y in zip(E,E[1:])) and E[-1]>0
   # Production present vs oracle halo injected into the same active present:
   # separately reconstruct selected isolated dark-base display samples from
   # analytic additive linear-HDR halo, vignette and stock tone mapping.
   src=src_field();put(src,68,69,(8,.5,2));v,row,ov=compare(native,src,r,'present-impulse');result['cases'].append(row);ref=np.zeros_like(v);ref[:,:,:3]=ov
   on,_=native.render('new','on');oracle_display,_=native.render('ref','on',reference=ref);off,_=native.render('old','off');stock_off,_=native.render('old','stock-off')
   assert packs['off.bin']==packs['stock-off.bin'] and packs['off-trace.bin']==packs['stock-off-trace.bin'];assert np.array_equal(off,stock_off)
   diff=np.abs(on.astype(np.int16)-oracle_display.astype(np.int16));assert diff.max()<=1
   # Beyond 5-pixel stock reconstruction support the base is exactly zero.
   yy,xx=np.indices((HEIGHT,WIDTH));far=((xx-68)**2+(yy-69)**2>8**2)&(ov[:,:,0]>0);assert np.all(off[far,:3]==0)
   uvx=(xx+.5)/WIDTH*2-1;uvy=(yy+.5)/HEIGHT*2-1;vg=1-.11*(uvx**2+uvy**2);linear=ov*INTENSITY*vg[:,:,None];tone=np.clip((linear*(2.51*linear+.03))/(linear*(2.43*linear+.59)+.14),0,1);analytic=np.rint(tone**(1/2.2)*255).astype(np.int16);analyticErr=int(np.max(np.abs(on[far,:3].astype(np.int16)-analytic[far])));assert analyticErr<=1
   assert bytes(native.device.queue.read_buffer(native.acc))==src.tobytes()
   legacy,_=native.render('old','on');result['present']={'activeVsOracleMaxU8':int(diff.max()),'activeVsOracleMismatchPixels':int(np.count_nonzero(diff.max(axis=2))),'analyticFarMaxU8':analyticErr,'analyticFarPixels':int(far.sum()),'offRawParamsExact':True,'offDisplayExact':True,'offDisplayHash':sha(off.tobytes()),'activeDisplayHash':sha(on.tobytes()),'legacyBloomDisplayHash':sha(legacy.tobytes()),'legacyVActiveChangedPixels':int(np.count_nonzero(np.any(on!=legacy,axis=2))),'accumulationUnchanged':True}
   # Warmed timing pairs. Relative cost gate only if sparse legacy increment
   # is positive >3x combined MAD and >0.2 ms; otherwise inconclusive.
   native.render('old','off',read=False);native.render('old','on',read=False);native.render('new','on',read=False,dense=True)
   timing={k:[] for k in ['legacyOff','legacyOn','denseCompute','denseTotal','densePresent']}
   for i in range(7):
    for k in (['legacyOff','legacyOn','denseCompute','denseTotal','densePresent'] if i%2==0 else ['densePresent','denseTotal','denseCompute','legacyOn','legacyOff']):
     if k=='denseCompute':ms=native.dense(src,read=False)
     elif k=='legacyOff':ms=native.render('old','off',read=False)
     elif k=='legacyOn':ms=native.render('old','on',read=False)
     elif k=='denseTotal':ms=native.render('new','on',read=False,dense=True)
     else:ms=native.render('new','on',read=False)
     timing[k].append(ms)
   med={k:median(vals) for k,vals in timing.items()};mads={k:mad(vals) for k,vals in timing.items()};increment=med['legacyOn']-med['legacyOff'];floor=max(.2,3*(mads['legacyOff']+mads['legacyOn']));measurable=increment>floor;ratio=med['denseCompute']/increment if measurable else None
   result['performance']={'ms':timing,'mediansMs':med,'madsMs':mads,'legacyBloomIncrementMs':increment,'noiseFloorMs':floor,'ratioDenseComputeToLegacyIncrement':ratio,'measurable':measurable,'pass':ratio<=3 if measurable else None,'scope':'software native only; no mobile or GPU timing claim'}
   native.close();transpose.close();result['status']='PASS' if ratio is None or ratio<=3 else 'COST-REJECT';result['caseCount']=len(result['cases']);result['worstMaxHorizontal']=max(c['maxHorizontal'] for c in result['cases']);result['worstMaxVertical']=max(c['maxVertical'] for c in result['cases']);result['worstRelativeEnergy']=max(c['relativeEnergyError'] for c in result['cases']);result['holes']=sum(c['holes'] for c in result['cases']);result['outOfSupport']=sum(c['outside'] for c in result['cases'])
   print('Summary',json.dumps({k:v for k,v in result.items() if k not in ['cases','performance']}),flush=True)
   print('Performance',json.dumps(result['performance']),flush=True)
 finally:
  (a.out/'native-receipt.json').write_text(json.dumps(result,indent=2,default=str)+'\n');device.destroy()
 if result.get('status')!='PASS':raise SystemExit(2)
if __name__=='__main__':main()
