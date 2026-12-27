#!/usr/bin/env python3
"""Native raw holdout evidence for independent oracle; same production WGSL,
no tuning. Requires separate scheduled native slot. Retains compressed input,
H/V float32 arrays and small present array, not arbitrary archive media."""
import argparse,hashlib,importlib.util,json,pathlib,tempfile,time
import numpy as np
import wgpu
path=pathlib.Path(__file__).with_name('native-c63-gaussian-bloom.py')
spec=importlib.util.spec_from_file_location('bloom_native',path);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def sha_array(a):return hashlib.sha256(a.tobytes()).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',required=True,type=pathlib.Path);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 cases=[];arrays={};result={'schemaVersion':1,'cases':cases,'caveat':'Software native post witness; independent oracle should evaluate raw arrays.'}
 adapter=wgpu.gpu.request_adapter_sync(power_preference='high-performance');device=adapter.request_device_sync();result['adapter']=dict(adapter.info);result['wgpuVersion']=wgpu.__version__
 try:
  with tempfile.TemporaryDirectory() as work:
   tmp=pathlib.Path(work);native=m.Native(device,m.pack(tmp,m.WIDTH,m.HEIGHT,1.35),m.WIDTH,m.HEIGHT);result['shaderHashes']=native.shaderHashes
   def retain(name,src,r,display=False):
    p=m.pack(tmp,m.WIDTH,m.HEIGHT,r);native.update_packs(p);h,v,ms=native.dense(src)
    arr={'source':src,'horizontal':h,'vertical':v,'denseParams':np.frombuffer(p['dense.bin'],dtype=np.float32).copy()}
    if display:
     arr['display'],_=native.render('new','on');arr['offDisplay'],_=native.render('old','off')
    cases.append({'id':name,'radius':r,'width':m.WIDTH,'height':m.HEIGHT,'threshold':m.THRESHOLD,'exposure':m.EXPOSURE,'intensity':m.INTENSITY,'computeMs':ms,'sha256':{k:sha_array(x) for k,x in arr.items()}})
    for k,x in arr.items():arrays[name+'__'+k]=x
    print(name,'raw retained',flush=True)
   for dy,dx in [(0,0),(0,1),(1,0),(1,1)]:
    src=m.src_field();m.put(src,66+dx,67+dy);retain(f'phase-{dx}-{dy}',src,1.35,display=(dx==dy==0))
   src=m.src_field();m.put(src,0,0);retain('corner-r3',src,3)
   src=m.src_field();src[:,:,:3]=np.array([2,.5,1],np.float32)*4;retain('constant-r3',src,3)
   src=m.src_field();m.put(src,68,69,(3,.75,1.5),n=7);src[0,0]=[np.nan,1,1,4];src[0,1]=[np.inf,0,0,4];src[0,2]=[-1,0,0,4];src[0,3]=[1,2,3,np.nan];src[0,4]=[0,0,0,0];src[0,5]=[1e8,1,1,4];retain('invalid-chromatic',src,1.35)
   src=m.src_field();
   for k in range(-6,7):m.put(src,68+k,69+k)
   retain('diagonal-r1p35',src,1.35)
   native.close()
  file=a.out/'raw-subset.npz';np.savez_compressed(file,**arrays);result['archiveSha256']=hashlib.sha256(file.read_bytes()).hexdigest();result['bytes']=file.stat().st_size;result['caseCount']=len(cases);result['status']='COMPLETE';print('Archive',result['archiveSha256'],result['bytes'],'bytes',flush=True)
 finally:
  (a.out/'raw-subset-receipt.json').write_text(json.dumps(result,indent=2,default=str)+'\n');device.destroy()
if __name__=='__main__':main()
