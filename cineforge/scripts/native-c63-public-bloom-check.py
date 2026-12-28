#!/usr/bin/env python3
"""Verify a portable Gaussian bloom patch against an unchanged public baseline
checkout: actual native legacy Vogel ON/OFF and new active post, no ray trace.
The baseline path must be an authorized matching source checkout.
"""
import argparse,importlib.util,pathlib,subprocess,tempfile,json,hashlib,time
import numpy as np
import wgpu
spec=importlib.util.spec_from_file_location('bloom_native',pathlib.Path(__file__).with_name('native-c63-gaussian-bloom.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
BASE=r'''import fs from 'node:fs';import path from 'node:path';import {presentWGSL} from './src/webgpu-post.js';import {packGpuParams} from './src/webgpu-renderer.js';
const dir=process.argv[1];const [w,h]=process.argv.slice(2,4).map(Number);const frame={objects:[],camera:{eye:[0,1,3],target:[0,0,0]},environment:{bloom:{intensity:.3,threshold:1.05,radius:1.35},exposure:1.25}};
function write(n,data){fs.writeFileSync(path.join(dir,n),typeof data==='string'?data:Buffer.from(data.buffer,data.byteOffset,data.byteLength));}
const on=packGpuParams(frame,w,h,0),off=packGpuParams({...frame,environment:{bloom:{intensity:0,threshold:1.05,radius:1.35},exposure:1.25}},w,h,0);write('baseline-present.wgsl',presentWGSL);write('baseline-params.bin',on.f32);write('baseline-on.bin',on.postF32);write('baseline-off.bin',off.postF32);'''
def sha(x):return hashlib.sha256(x).hexdigest()
def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--baseline',required=True,type=pathlib.Path);p.add_argument('--out',required=True,type=pathlib.Path);a=p.parse_args();a.out.mkdir(parents=True,exist_ok=True)
 result={'schemaVersion':1,'scope':'Public legacy positive/zero and Gaussian active native synthetic post; no physical GPU or timing promise.','phaseCases':[]}
 adapter=wgpu.gpu.request_adapter_sync(power_preference='high-performance');device=adapter.request_device_sync();result['adapter']=dict(adapter.info);result['wgpuVersion']=wgpu.__version__
 try:
  with tempfile.TemporaryDirectory() as tmp:
   tmp=pathlib.Path(tmp);w=m.WIDTH;h=m.HEIGHT;r=1.35;packs=m.pack(tmp,w,h,r)
   subprocess.run(['node','--input-type=module','-e',BASE,str(tmp),str(w),str(h)],cwd=a.baseline.resolve(),check=True)
   baseline={p.name:p.read_bytes() for p in tmp.glob('baseline-*')};assert baseline['baseline-present.wgsl']==packs['present-old.wgsl'];assert baseline['baseline-params.bin']==packs['params.bin'];assert baseline['baseline-on.bin']==packs['on.bin'];assert baseline['baseline-off.bin']==packs['off.bin']
   native=m.Native(device,packs,w,h);result['shaderHashes']=native.shaderHashes
   mod=device.create_shader_module(code=baseline['baseline-present.wgsl'].decode());old=device.create_render_pipeline(layout='auto',vertex={'module':mod,'entry_point':'vertex','buffers':[]},fragment={'module':mod,'entry_point':'fragment','targets':[{'format':'rgba8unorm'}]},primitive={'topology':'triangle-list'})
   old_group=native.bg(old,[native.params,native.acc,native.guides,native.aux,native.grade]);
   def baseline_render(mode):
    device.queue.write_buffer(native.grade,0,baseline['baseline-'+mode+'.bin']);enc=device.create_command_encoder();rp=enc.begin_render_pass(color_attachments=[{'view':native.tex.create_view(),'load_op':'clear','store_op':'store','clear_value':(0,0,0,1)}]);rp.set_pipeline(old);rp.set_bind_group(0,old_group);rp.draw(3);rp.end();device.queue.submit([enc.finish()]);device.queue.on_submitted_work_done_sync()
    return np.frombuffer(device.queue.read_texture({'texture':native.tex},{'bytes_per_row':w*4,'rows_per_image':h},(w,h,1)),np.uint8).reshape(h,w,4).copy()
   ref=None;support=native.dispatch['support'];maxShift=0
   for dx,dy in [(0,0),(1,0),(0,1),(1,1)]:
    src=m.src_field();x=w//2+dx;y=h//2+dy;m.put(src,x,y);v,row,ov=m.compare(native,src,r,f'public-phase-{dx}-{dy}');result['phaseCases'].append(row)
    crop=v[y-support:y+support+1,x-support:x+support+1,:3];ref=crop.copy() if ref is None else ref;maxShift=max(maxShift,float(np.abs(crop-ref).max()));assert maxShift<=3e-5
    if dx==dy==0:
     for mode in ['off','on']:
      before=baseline_render(mode);after,_=native.render('old',mode);assert np.array_equal(before,after)
      result['legacy-'+mode]={'exact':True,'displaySha256':sha(after.tobytes()),'pixels':w*h}
     active,_=native.render('new','on');oracle=np.zeros_like(v);oracle[:,:,:3]=ov;expected,_=native.render('ref','on',reference=oracle);assert np.array_equal(active,expected);result['active']={'displaySha256':sha(active.tobytes()),'oracleEqual':True,'rawSha256':sha(v.tobytes())}
   result['translationMax']=maxShift;result['stockSourceExact']=True;result['stockPackExact']=True;result['status']='PASS';native.close();print(json.dumps(result),flush=True)
 finally:
  (a.out/'public-native-receipt.json').write_text(json.dumps(result,indent=2,default=str)+'\n');device.destroy()
if __name__=='__main__':main()
