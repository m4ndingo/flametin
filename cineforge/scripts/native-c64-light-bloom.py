#!/usr/bin/env python3
"""Scoped native public combined ordinary extended punctual R + dense HDR Gaussian post,
same packed frame, production WGSL, no image substitution. CPU software
timing is a scoped diagnostic, not a physical GPU/browser benchmark."""
import argparse,hashlib,importlib.util,json,pathlib,statistics,struct,time
import numpy as np
from PIL import Image
import wgpu

def sha(b):return hashlib.sha256(b).hexdigest()
def load(p):return json.loads(p.read_bytes())
def put(p,b):p.write_bytes(b)
def med(xs):return statistics.median(xs)
def mad(xs):
 m=med(xs);return med([abs(v-m) for v in xs])
path=pathlib.Path(__file__).with_name('native-c63-gaussian-bloom.py')
spec=importlib.util.spec_from_file_location('bloom_oracle',path);oracle=importlib.util.module_from_spec(spec);spec.loader.exec_module(oracle)
S=wgpu.BufferUsage.STORAGE;COPY=wgpu.BufferUsage.COPY_DST;READ=wgpu.BufferUsage.COPY_SRC;U=wgpu.BufferUsage.UNIFORM

class Native:
 def __init__(self,device,packed):
  self.device=device;self.packed=packed;self.pipes={};self.compilation={}
 def pipeline(self,name,present=False):
  if name not in self.pipes:
   t=time.perf_counter();source=(self.packed/'shaders'/name).read_text();shader=self.device.create_shader_module(code=source)
   if present:self.pipes[name]=self.device.create_render_pipeline(layout='auto',vertex={'module':shader,'entry_point':'vertex','buffers':[]},fragment={'module':shader,'entry_point':'fragment','targets':[{'format':'rgba8unorm'}]},primitive={'topology':'triangle-list'})
   else:self.pipes[name]=self.device.create_compute_pipeline(layout='auto',compute={'module':shader,'entry_point':'main'})
   self.compilation[name]=(time.perf_counter()-t)*1000
   print('Compiled',name,round(self.compilation[name],2),'ms',flush=True)
  return self.pipes[name]
 def group(self,pipe,bufs):
  return self.device.create_bind_group(layout=pipe.get_bind_group_layout(0),entries=[{'binding':i,'resource':{'buffer':b}} for i,b in enumerate(bufs)])
 def bind(self,path,usage):return self.device.create_buffer_with_data(data=path.read_bytes(),usage=usage)

class Case:
 def __init__(self,native,meta):
  self.n=native;self.d=native.device;self.meta=meta;self.path=native.packed/'cases'/meta['key'];self.w=meta['width'];self.h=meta['height'];self.spp=meta['samples'];self.nbytes=self.w*self.h*16;self.resources=[]
  def bind(name,usage):
   b=self.n.bind(self.path/name,usage);self.resources.append(b);return b
  def alloc(size,usage):
   b=self.d.create_buffer(size=size,usage=usage);self.resources.append(b);return b
  self.u=bind('main.bin',U|COPY);self.initial=bytearray((self.path/'main.bin').read_bytes());tri=bind('tri.bin',S);nodes=bind('nodes.bin',S);mat=bind('mat.bin',S)
  self.acc=alloc(self.nbytes,S|READ);compact=meta['probeCount']*16 if meta['traversal']!='fast' else 0
  self.guide=alloc(self.nbytes+compact,S|READ);self.aux=alloc(self.nbytes,S|READ);self.grade=bind('post.bin',U|COPY)
  self.trace=self.n.pipeline(meta['shader']);items=[self.u,tri,nodes,mat,self.acc,self.guide,self.aux]
  if meta['traversal']!='fast':items.append(bind('escapes.bin',S))
  if meta['ext']:items.append(bind('lighting.bin',U))
  self.trace_group=self.n.group(self.trace,items)
  self.old=self.n.pipeline('present-off.wgsl',present=True)
  self.old_group=self.n.group(self.old,[self.u,self.acc,self.guide,self.aux,self.grade])
  self.tex=self.d.create_texture(size=(self.w,self.h,1),format='rgba8unorm',usage=wgpu.TextureUsage.RENDER_ATTACHMENT|wgpu.TextureUsage.COPY_SRC)
  if meta['gaussian']:
   self.H=self.n.pipeline('H.wgsl');self.V=self.n.pipeline('V.wgsl');self.dense_present=self.n.pipeline('present-gaussian.wgsl',present=True)
   self.coeff=bind('dense.bin',U|COPY);self.horiz=alloc(self.nbytes,S|READ);self.vert=alloc(self.nbytes,S|READ)
   self.h_group=self.n.group(self.H,[self.coeff,self.acc,self.horiz]);self.v_group=self.n.group(self.V,[self.coeff,self.horiz,self.vert])
   self.dense_group=self.n.group(self.dense_present,[self.u,self.acc,self.guide,self.aux,self.grade,self.vert])
   # Ordinary comparator on exact same traced data, post-intensity zero.
   separate=(self.n.packed/'cases'/meta['id'].replace('-gaussian','-off')/'post.bin')
   bg=self.d.create_buffer_with_data(data=separate.read_bytes(),usage=U);self.resources.append(bg)
   self.old_group=self.n.group(self.old,[self.u,self.acc,self.guide,self.aux,bg])
 def trace_all(self):
  start=time.perf_counter()
  for i in range(self.spp):
   p=bytearray(self.initial);struct.pack_into('<I',p,38*4,i);self.d.queue.write_buffer(self.u,0,p)
   e=self.d.create_command_encoder();cp=e.begin_compute_pass();cp.set_pipeline(self.trace);cp.set_bind_group(0,self.trace_group);cp.dispatch_workgroups((self.w+7)//8,(self.h+7)//8);cp.end()
   self.d.queue.submit([e.finish()]);self.d.queue.on_submitted_work_done_sync()
  return (time.perf_counter()-start)*1000
 def post(self,mode=None,oracle_v=None):
  dense=self.meta['gaussian'] if mode is None else mode
  t=time.perf_counter();enc=self.d.create_command_encoder();temp=None
  if dense and oracle_v is None:
   for pipe,group,axis in [(self.H,self.h_group,'H'),(self.V,self.v_group,'V')]:
    p=enc.begin_compute_pass();p.set_pipeline(pipe);p.set_bind_group(0,group);p.dispatch_workgroups(*self.meta['dense'][axis]);p.end()
  if dense and oracle_v is not None:
   temp=self.d.create_buffer_with_data(data=oracle_v.tobytes(),usage=S)
   group=self.n.group(self.dense_present,[self.u,self.acc,self.guide,self.aux,self.grade,temp])
  else:group=self.dense_group if dense else self.old_group
  p=enc.begin_render_pass(color_attachments=[{'view':self.tex.create_view(),'load_op':'clear','store_op':'store','clear_value':(0,0,0,1)}]);p.set_pipeline(self.dense_present if dense else self.old);p.set_bind_group(0,group);p.draw(3);p.end();self.d.queue.submit([enc.finish()]);self.d.queue.on_submitted_work_done_sync()
  elapsed=(time.perf_counter()-t)*1000
  if temp:temp.destroy()
  return elapsed
 def pixels(self):
  return np.frombuffer(self.d.queue.read_texture({'texture':self.tex},{'bytes_per_row':self.w*4,'rows_per_image':self.h},(self.w,self.h,1)),dtype=np.uint8).reshape(self.h,self.w,4).copy()
 def arr(self,buf):
  return np.frombuffer(self.d.queue.read_buffer(buf),dtype='<f4').copy()
 def capture(self,out):
  out.mkdir(parents=True,exist_ok=True)
  trace_ms=self.trace_all();acc=self.arr(self.acc).reshape(self.h,self.w,4);guides=self.arr(self.guide).reshape(-1,4);aux=self.arr(self.aux).reshape(self.h,self.w,4);pre=acc.tobytes()
  assert np.isfinite(acc).all() and (acc[:,:,3]==self.spp).all() and np.isfinite(guides).all() and np.isfinite(aux).all()
  full=guides[:self.w*self.h];idx=np.fromfile(self.path/'probeIndices.bin',dtype='<u4');expect=np.fromfile(self.path/'probeHits.bin',dtype=np.uint8)>0
  depths=full[idx,3];assert np.array_equal(depths>0,expect) and np.all((full[:,3]>0)|(full[:,3]==-1))
  compact=None
  if self.meta['traversal']!='fast':
   actual=guides[self.w*self.h:];assert np.array_equal(actual,full[idx]);compact=len(idx)
  post_ms=self.post();display=self.pixels();assert self.arr(self.acc).tobytes()==pre
  assert self.arr(self.guide).tobytes()==guides.tobytes() and self.arr(self.aux).tobytes()==aux.tobytes()
  Image.fromarray(display).save(out/'display.png')
  put(out/'accum.bin',pre);put(out/'guides.bin',guides.tobytes());put(out/'aux.bin',aux.tobytes())
  record={'key':self.meta['key'],'traceMs':trace_ms,'postMs':post_ms,'totalMs':trace_ms+post_ms,'probes':{'matched':len(idx),'compact4WordsMatched':compact,'fullHitCount':int((full[:,3]>0).sum())},'sha256':{k:sha((out/k).read_bytes()) for k in ['accum.bin','guides.bin','aux.bin','display.png']},'finite':True,'exactSamples':self.spp,'roiLinearMean':float((acc[35:45,56:72,:3]/self.spp).mean()),'roiDisplayMean':float(display[35:45,56:72,:3].mean()),'accumulationAndGuideAuxUnchangedByPost':True}
  if self.meta['gaussian']:
   h=self.arr(self.horiz).reshape(self.h,self.w,4);v=self.arr(self.vert).reshape(self.h,self.w,4)
   assert np.isfinite(h).all() and np.isfinite(v).all() and not np.any(h[:,:,3]) and not np.any(v[:,:,3])
   cfg=self.meta['environment']['bloom'];e=self.meta['environment']['exposure'];bright=oracle.bright_oracle(acc,e,cfg['threshold']);oh,ov=oracle.convolve_oracle(bright,cfg['radius'])
   eh=float(np.max(np.abs(h[:,:,:3]-oh)));ev=float(np.max(np.abs(v[:,:,:3]-ov)))
   expected=ov.sum(axis=(0,1));actual=v[:,:,:3].sum(axis=(0,1),dtype=np.float64);err=float(np.max(np.abs(actual-expected)/np.maximum(expected,1e-9)))
   holes=int(np.sum((ov[:,:,0]>0)&(v[:,:,0]<=0)));outside=int(np.sum((ov[:,:,0]==0)&(v[:,:,0]!=0)))
   assert max(eh,ev)<=3e-5,(self.meta['key'],eh,ev);assert err<=2e-5,(self.meta['key'],err);assert holes==outside==0
   put(out/'H.bin',h.tobytes());put(out/'V.bin',v.tobytes())
   ref=np.zeros_like(v);ref[:,:,:3]=ov.astype(np.float32);put(out/'oracleHalo.bin',ref.tobytes())
   self.post(mode=True,oracle_v=ref);oracle_display=self.pixels();assert self.arr(self.acc).tobytes()==pre
   diff=int(np.max(np.abs(display.astype(np.int16)-oracle_display.astype(np.int16))));assert diff<=1,(self.meta['key'],diff)
   Image.fromarray(oracle_display).save(out/'oraclePresent.png')
   record['psf']={'maxH':eh,'maxV':ev,'relativeEnergyError':err,'supportHoles':holes,'outsideSupport':outside,'expectedEnergy':expected.tolist(),'actualEnergy':actual.tolist(),'brightPixels':int((bright[:,:,0]>0).sum()),'haloPixels':int((v[:,:,0]>0).sum()),'haloRoiMean':float(v[35:45,56:72,:3].mean()),'maxDisplayVsOracleLSB':diff,'displayChangedVsOraclePixels':int((display!=oracle_display).any(2).sum())}
   for k in ['H.bin','V.bin','oracleHalo.bin','oraclePresent.png']:record['sha256'][k]=sha((out/k).read_bytes())
  (out/'case-result.json').write_text(json.dumps(record,indent=2)+'\n')
  return record
 def warm(self):
  return self.trace_all(),self.post()
 def close(self):
  for b in self.resources:b.destroy()
  self.tex.destroy()

def geometry_roi(packed):
 # Independent f64 center rays and nearest triangles on the preregistered
 # fixed floor disc, not a selection chosen from render pixels. All public
 # case pack bytes are compared to the geometry witness before dispatch.
 base=packed/'cases'/'c64-lb-spot-center-gaussian';blocked=packed/'cases'/'c64-lb-spot-blocked-gaussian';p=np.fromfile(base/'main.bin',dtype='<f4').astype(np.float64);w,h=128,72;eye=p[:3];ii=np.arange(w*h)
 x=(2*((ii%w)+.5)/w-1)*p[7];y=(2*((ii//w)+.5)/h-1)*p[15];ray=p[4:7]+x[:,None]*p[8:11]-y[:,None]*p[12:15];ray/=np.linalg.norm(ray,axis=1,keepdims=True)
 t=np.divide(-eye[1],ray[:,1],out=np.full(len(ii),np.inf),where=ray[:,1]!=0);q=eye+np.where(np.isfinite(t),t,0)[:,None]*ray
 candidates=np.flatnonzero(np.isfinite(t)&(t>0)&(np.sum(q[:,[0,2]]**2,axis=1)<=.2**2));assert len(candidates)>0
 def nearest(path):
  tri=np.fromfile(path/'tri.bin',dtype='<f4').astype(np.float64).reshape(-1,24);v0=tri[:,:3];e1=tri[:,4:7];e2=tri[:,8:11];d=ray[candidates];v=eye-v0;cr=np.cross(d[:,None,:],e2);det=np.sum(e1*cr,axis=-1);inv=np.divide(1.,det,out=np.zeros_like(det),where=abs(det)>1e-9);u=np.sum(v*cr,axis=-1)*inv;qq=np.cross(v,e1);vv=np.sum(d[:,None,:]*qq,axis=-1)*inv;tt=np.sum(qq*e2,axis=-1)*inv;valid=(abs(det)>1e-9)&(u>=0)&(vv>=0)&(u+vv<=1)&(tt>1e-5)&(tt<1e5);return np.min(np.where(valid,tt,np.inf),axis=1)
 d0=nearest(base);d1=nearest(blocked);plane=t[candidates];tol=np.maximum(5e-5,2e-5*abs(plane));roi=candidates[(abs(d0-plane)<=tol)&(abs(d1-plane)<=tol)]
 expected=[4541,4542,4543,4544,4545,4546,4668,4669,4670,4671,4672,4673,4674,4675,4796,4797,4798,4799,4800,4801,4802,4803,4925,4926,4927,4928,4929,4930];assert roi.tolist()==expected,('fixed floor geometry changed',roi.tolist())
 return roi

def main():
 ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--packed',type=pathlib.Path,required=True);ap.add_argument('--out',type=pathlib.Path,required=True);ap.add_argument('--quick',action='store_true',help='Only spot center/dark/outside/blocked and zero/underflow; no timing gate');a=ap.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 m=load(a.packed/'pack-manifest.json');metas={x['key']:load(a.packed/'cases'/x['key']/'case.json') for x in m['cases']}
 for k,x in metas.items():
  for fn,digest in x['files'].items():assert sha((a.packed/'cases'/k/fn).read_bytes())==digest,(k,fn)
 for fn,digest in m['shaderHashes'].items():assert sha((a.packed/'shaders'/fn).read_bytes())==digest
 selected=['spot-dark-gaussian','spot-center-off','spot-center-gaussian','spot-center-zero','spot-center-underflow','spot-outside-gaussian','spot-penumbra-gaussian','spot-blocked-gaussian']
 if not a.quick:selected=['9-dark-gaussian','9-lit-off','9-lit-gaussian','16-dark-gaussian','16-lit-off','16-lit-gaussian']+selected
 keys=['c64-lb-'+v for v in selected];assert all(k in metas for k in keys)
 physical_roi=geometry_roi(a.packed);(a.out/'geometry-roi-before-native.json').write_text(json.dumps({'selection':'f64 center nearest triangle on y=0 radius .2; fixed 28 pixels before dispatch','indices':physical_roi.tolist(),'count':len(physical_roi)},indent=2)+'\n')
 adapter=wgpu.gpu.request_adapter_sync(power_preference='high-performance');device=adapter.request_device_sync();n=Native(device,a.packed)
 result={'status':'running','scope':'Public directional R synthetic procedural light/halo fixture; no physical GPU, browser, P visual, temporal or cost certification.','adapter':dict(adapter.info),'wgpuVersion':wgpu.__version__,'actualNativeNotBrowser':True,'physicalGpuUserVerified':False,'packedManifestSHA256':sha((a.packed/'pack-manifest.json').read_bytes()),'shaderHashes':m['shaderHashes'],'caseSelection':keys,'cases':[]}
 print('Adapter',result['adapter'],flush=True)
 try:
  for k in keys:
   print('CASE',k,flush=True);c=Case(n,metas[k])
   try:record=c.capture(a.out/'cases'/k);result['cases'].append(record)
   finally:c.close()
   print('PASS',k,record['roiLinearMean'],record.get('psf',{}),flush=True)
  groups={x['key']:x for x in result['cases']};reportPairs=[]
  for key,x in groups.items():
   off=key.replace('-gaussian','-off')
   if key.endswith('-gaussian') and off in groups:
    for f in ['accum.bin','guides.bin','aux.bin']:assert x['sha256'][f]==groups[off]['sha256'][f],(key,f)
    reportPairs.append({'off':off,'gaussian':key,'exactRawTraceGuideAux':True})
  for name in ['spot-center-zero','spot-center-underflow']:
   x=groups['c64-lb-'+name];o=groups['c64-lb-spot-center-off'];assert x['sha256']==o['sha256']
  if not a.quick:
   for prefix in ['9','16']:
    dark=groups[f'c64-lb-{prefix}-dark-gaussian'];lit=groups[f'c64-lb-{prefix}-lit-gaussian'];assert lit['roiLinearMean']>3*dark['roiLinearMean'];assert lit['psf']['brightPixels']>0 and lit['psf']['haloPixels']>0;assert dark['psf']['brightPixels']==dark['psf']['haloPixels']==0
  dark=groups['c64-lb-spot-dark-gaussian'];center=groups['c64-lb-spot-center-gaussian'];outside=groups['c64-lb-spot-outside-gaussian'];pen=groups['c64-lb-spot-penumbra-gaussian'];blocked=groups['c64-lb-spot-blocked-gaussian']
  assert dark['sha256']['accum.bin']==outside['sha256']['accum.bin'] and dark['psf']['haloPixels']==outside['psf']['haloPixels']==0
  assert dark['roiLinearMean']<pen['roiLinearMean']<center['roiLinearMean'] and center['psf']['haloPixels']>0
  def roi(k):return np.fromfile(a.out/'cases'/k/'accum.bin',dtype='<f4').reshape(72,128,4)[35:45,56:72]
  # The independent predeclared receiver geometry ROI is the valid causal
  # scope. This broad original floor ROI retains its negative evidence if a
  # scene-wide comparison differs, rather than retuning its threshold.
  broad=bool(np.array_equal(roi(blocked['key']),roi(dark['key'])));diff=int(np.any(roi(blocked['key'])!=roi(dark['key']),axis=2).sum());result['broadFloorRoiExactDark']=broad;result['broadFloorRoiDifferentPixels']=diff
  def geom_values(k):return np.fromfile(a.out/'cases'/k/'accum.bin',dtype='<f4').reshape(-1,4)[physical_roi]
  result['geometryRoiCount']=len(physical_roi);result['geometryRoiExactBlockedDark']=bool(np.array_equal(geom_values(blocked['key']),geom_values(dark['key'])));assert result['geometryRoiExactBlockedDark']
  assert blocked['psf']['haloRoiMean']<=1e-6,(blocked['psf'],dark['psf'])
  result['exactPairs']=reportPairs;result['explicitZeroAndUnderflowExactOff']=True;result['causalBrightPass']=True;result['compileMilliseconds']=n.compilation;result['status']='PASS_SCOPED_GEOMETRY_ROI' if not broad else 'PASS_FUNCTIONAL_BROAD_ROI_EXACT';print('Public native',result['status'],flush=True)
 finally:
  (a.out/'receipt.json').write_text(json.dumps(result,indent=2,default=str)+'\n');device.destroy()
if __name__=='__main__':main()
