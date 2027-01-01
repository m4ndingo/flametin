#!/usr/bin/env python3
"""Optional native WGSL integration smoke: same source shader, scene and params.
Requires Python wgpu + numpy + Pillow and Node. This is not a browser or GPU
benchmark; report the actual adapter, which may be CPU software.
"""
import argparse, hashlib, json, os, pathlib, subprocess, tempfile, time
import numpy as np
import wgpu
from PIL import Image
ROOT=pathlib.Path(__file__).resolve().parents[1]

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--film',default='alta');p.add_argument('--module',default='',help='Optional local scene module basename, e.g. nebula.js');p.add_argument('--parameters',default='',help='Optional exported project parameter JSON; renders selected A/B state');p.add_argument('--time',type=float,default=2.8);p.add_argument('--width',type=int,default=160);p.add_argument('--height',type=int,default=90);p.add_argument('--samples',type=int,default=2);p.add_argument('--batch',type=int,default=1,help='Present only at batch end (actual shader dispatches remain one per sample)');p.add_argument('--compat',action='store_true',help='Use stackless threaded mobile compatibility traversal');p.add_argument('--near',action='store_true',help='Use direction-ordered parent-linked compatibility traversal');p.add_argument('--directional',action='store_true',help='Use four XZ directional escape ropes');p.add_argument('--tile',type=int,default=128,help='Compatibility tile size (0 = untiled reference)');p.add_argument('--tile-batch',type=int,default=1,help='Compute tile submissions per queue wait');p.add_argument('--post-tile-batch',type=int,default=1,help='Postfilter scissor tiles per render pass');p.add_argument('--animation',action='store_true',help='Use static/dynamic buffer plan and update a frame at 24 FPS from scene time zero');p.add_argument('--compare-reconstruction',action='store_true',help='Capture detail profiles 0/.5/1 from identical accumulation at 8/24/final samples');p.add_argument('--diagnostics',action='store_true',help='Opt-in one-sample GPU diagnostic buffers (same renderer ABI); saves actual raw guide/aux little-endian float32 files');p.add_argument('--output',type=pathlib.Path,required=True);a=p.parse_args()
 assert a.width>0 and a.height>0 and a.samples>0 and a.batch>0
 if a.tile<0 or (a.tile and a.tile%8):raise SystemExit('Tile size must be zero or a multiple of 8')
 if not 1<=a.tile_batch<=8 or not 1<=a.post_tile_batch<=8:raise SystemExit('Tile batches must be 1–8')
 if (a.near or a.directional) and not a.compat:raise SystemExit('--near/--directional requires --compat')
 if a.near and a.directional:raise SystemExit('Choose only one traversal variant')
 if a.compat and a.animation:raise SystemExit('Compatibility route builds each complete pose; do not combine --compat and --animation.')
 if a.diagnostics and (a.samples!=1 or a.animation or a.near):raise SystemExit('--diagnostics requires exactly one sample, a complete static pose, and a supported fast/compat/directional route')
 a.output.mkdir(parents=True,exist_ok=True)
 with tempfile.TemporaryDirectory() as temp:
  tmp=pathlib.Path(temp);t0=time.perf_counter()
  code=r'''import fs from 'node:fs'; import path from 'node:path'; import {films} from './examples/films.js'; import {buildGpuScene} from './src/gpu-scene.js'; import {prepareGpuAnimation} from './src/gpu-animation.js'; import {packGpuParams} from './src/webgpu-renderer.js'; import {denseBloomRequested} from './src/bloom-gaussian.js'; import {denyRestrictedExperimentalNative} from './src/restricted-native-offline.js'; import {denyFiniteDryOffline} from './src/finite-dry-route.js'; import {denyVertexColorOffline} from './src/vertex-color-entry.js';import {rectLightAdvertised,assertRectLightFilmFrame,denyRectLightOffline,RECT_OFFLINE_UNAVAILABLE} from './src/rect-light-entry.js'; import {importProjectParameters,parameterizedFilm,parameterSettingsKey} from './src/project-parameters.js'; import {shelterScene,shelterTrace} from './src/shelter-materials.js'; import {traceWGSL,traceCompatibilityWGSL,traceNearCompatibilityWGSL,traceDirectionalCompatibilityWGSL,presentWGSL} from './src/webgpu-shaders.js'; import {buildBvhEscapes,buildBvhParentLinks,buildBvhDirectionalEscapes,probePackedScene} from './src/gpu-compat.js'; const [dir,id,t,w,h,mode,moduleName,parameterPath,compatMode,diagnostics]=process.argv.slice(1);let candidates=films;if(moduleName){if(!/^[A-Za-z0-9_-]+\.js$/.test(moduleName)||moduleName==='films.js')throw Error('invalid local module basename');const mod=await import('./examples/'+moduleName);candidates=Array.isArray(mod.films)?mod.films:mod.film?[mod.film]:[];}let film=candidates.find(f=>f.id===id);if(!film)throw Error('unknown film');if(rectLightAdvertised(film))throw Error(RECT_OFFLINE_UNAVAILABLE);const authored=film;film={...authored,frame:t=>denyRestrictedExperimentalNative(denyRectLightOffline(assertRectLightFilmFrame(authored,denyVertexColorOffline(authored.frame(t),'native R authored frame')),authored),'R')};let parameterMode='A',parameterKey='[]';if(parameterPath){const ps=importProjectParameters(fs.readFileSync(parameterPath,'utf8'),film.id);film=parameterizedFilm(film,ps);parameterMode=ps.mode;parameterKey=parameterSettingsKey(ps);}let frame=denyRectLightOffline(denyFiniteDryOffline(assertRectLightFilmFrame(film,film.frame(+t))),film),scene,update=null;denyRestrictedExperimentalNative(frame,'R');function write(name,data){fs.writeFileSync(path.join(dir,name),data)}function arr(x){return Buffer.from(x.buffer,x.byteOffset,x.byteLength)};if(mode==='animation'){const index=Math.round(+t*24);if(Math.abs(index/24-(+t))>1e-8)throw Error('animation smoke time must align to 24fps');const plan=prepareGpuAnimation({film,start:0,count:Math.round(film.duration*24),fps:24});if(!plan.optimized)throw Error(plan.reason);update=plan.update(index);if(!update.optimized)throw Error(update.reason);scene=plan.initialScene;frame=denyRectLightOffline(denyFiniteDryOffline(assertRectLightFilmFrame(film,update.frame)),film);denyRestrictedExperimentalNative(frame,'R');for(let i=0;i<update.writes.length;i++){const w=update.writes[i];write('update-'+i,w.data instanceof ArrayBuffer?Buffer.from(w.data):arr(w.data))}write('writes.json',JSON.stringify(update.writes.map(({buffer,offset},i)=>({buffer,offset,file:'update-'+i}))));}else scene=buildGpuScene(frame);if(denseBloomRequested(frame.environment))throw Error('Active Gaussian bloom requires dedicated native study route; use browser WebGPU R');const p=packGpuParams(frame,+w,+h,update?.nodeCount??scene.nodeCount);if(p.f32.byteLength===512)throw Error('RectLight R: native smoke route unavailable');if(p.atmosphereF32)throw Error('Physical atmosphere: legacy native R cannot render the active experimental route; use the browser WebGPU R route');write('tri',arr(scene.triangles));write('bvh',Buffer.from(scene.nodes));write('mat',arr(scene.materials));if(p.lightingF32)throw Error('Extended lighting/shaft approximation: legacy native smoke cannot render this route; use browser WebGPU R');write('params',arr(p.f32));write('post-params',arr(p.postF32));if(compatMode!=='fast')write('escapes',arr(compatMode==='directional'?buildBvhDirectionalEscapes(scene.nodes,scene.nodeCount):compatMode==='near'?buildBvhParentLinks(scene.nodes,scene.nodeCount):buildBvhEscapes(scene.nodes,scene.nodeCount)));const probe=mode==='animation'?null:probePackedScene(scene,p,+w,+h);if(probe){write('probe-indices',arr(probe.indices));write('probe-hits',arr(probe.hits));}let trace=compatMode==='directional'?traceDirectionalCompatibilityWGSL:compatMode==='near'?traceNearCompatibilityWGSL:compatMode==='compat'?traceCompatibilityWGSL:traceWGSL;if(diagnostics==='yes'){const d=await import('./src/webgpu-diagnostics.js');trace=compatMode==='directional'?d.diagnosticDirectionalWGSL:compatMode==='compat'?d.diagnosticCompatibilityWGSL:d.diagnosticTraceWGSL;if(typeof trace!=='string')throw Error('Missing diagnostic kernel');}if(shelterScene(scene)){if(diagnostics==='yes'||mode==='animation')throw Error('Shelter materials need a full R still without diagnostics');trace=shelterTrace(trace);}write('trace.wgsl',trace);write('present.wgsl',presentWGSL);write('scene.json',JSON.stringify({triangleCount:update?.triangleCount??scene.triangleCount,nodeCount:update?.nodeCount??scene.nodeCount,materialCount:update?.materialCount??scene.materialCount,buildMs:scene.buildMs,animation:!!update,updateMs:update?.buildMs??null,parameterMode,parameterKey}));'''
  subprocess.run(['node','--input-type=module','-e',code,str(tmp),a.film,str(a.time),str(a.width),str(a.height),'animation' if a.animation else 'full',a.module,a.parameters,'directional' if a.directional else 'near' if a.near else 'compat' if a.compat else 'fast','yes' if a.diagnostics else 'no'],cwd=ROOT,check=True)
  scene=json.loads((tmp/'scene.json').read_text());pack_s=time.perf_counter()-t0
  adapter=wgpu.gpu.request_adapter_sync(power_preference='high-performance');device=adapter.request_device_sync();info=dict(adapter.info)
  trace_code=(tmp/'trace.wgsl').read_text();present_code=(tmp/'present.wgsl').read_text();trace=device.create_shader_module(code=trace_code);present=device.create_shader_module(code=present_code)
  pipe=device.create_compute_pipeline(layout='auto',compute={'module':trace,'entry_point':'main'})
  render=device.create_render_pipeline(layout='auto',vertex={'module':present,'entry_point':'vertex','buffers':[]},fragment={'module':present,'entry_point':'fragment','targets':[{'format':'rgba8unorm'}]},primitive={'topology':'triangle-list'})
  print('Compiled both WGSL modules and pipelines',info,flush=True)
  S=wgpu.BufferUsage.STORAGE;COPY=wgpu.BufferUsage.COPY_DST;READ=wgpu.BufferUsage.COPY_SRC
  def b(name,usage):return device.create_buffer_with_data(data=(tmp/name).read_bytes(),usage=usage)
  u=b('params',wgpu.BufferUsage.UNIFORM|COPY);tri=b('tri',S|COPY);nodes=b('bvh',S|COPY);mat=b('mat',S|COPY)
  if a.animation:
   lookup={'triangles':tri,'nodes':nodes,'materials':mat}
   for update in json.loads((tmp/'writes.json').read_text()):
    device.queue.write_buffer(lookup[update['buffer']],update['offset'],(tmp/update['file']).read_bytes())
  n=a.width*a.height*16;compact_count=min(a.width,16)*min(a.height,9) if a.compat else 0;acc=device.create_buffer(size=n,usage=S|READ);guides=device.create_buffer(size=n+compact_count*16,usage=S|READ)
  def bg(p,bufs):return device.create_bind_group(layout=p.get_bind_group_layout(0),entries=[{'binding':i,'resource':{'buffer':x}} for i,x in enumerate(bufs)])
  trace_buffers=[u,tri,nodes,mat,acc,guides];post_buffers=[u,acc,guides]
  if '@binding(6)' in trace_code:
   aux=device.create_buffer(size=n*(6 if a.diagnostics else 1),usage=S|READ);trace_buffers.append(aux)
   if '@binding(3)' in present_code:post_buffers.append(aux)
  if '@binding(4) var<uniform> bloom' in present_code:post_buffers.append(b('post-params',wgpu.BufferUsage.UNIFORM|COPY))
  if a.compat:trace_buffers.append(b('escapes',S|COPY))
  trace_group=bg(pipe,trace_buffers);post_group=bg(render,post_buffers);tex=device.create_texture(size=(a.width,a.height,1),format='rgba8unorm',usage=wgpu.TextureUsage.RENDER_ATTACHMENT|wgpu.TextureUsage.COPY_SRC)
  params=bytearray((tmp/'params').read_bytes());samples=[]
  import struct
  tile=a.tile if a.compat and a.tile else max(a.width,a.height)
  tiles=[(x,y,min(tile,a.width-x),min(tile,a.height-y)) for y in range(0,a.height,tile) for x in range(0,a.width,tile)]
  compute_waits=0;post_passes=0;reconstruction=[]
  for i in range(a.samples):
   t=time.perf_counter();struct.pack_into('<I',params,38*4,i)
   for j,(x,y,w,h) in enumerate(tiles):
    struct.pack_into('<ff',params,42*4,float(x),float(y));device.queue.write_buffer(u,0,params)
    enc=device.create_command_encoder();cp=enc.begin_compute_pass();cp.set_pipeline(pipe);cp.set_bind_group(0,trace_group);cp.dispatch_workgroups((w+7)//8,(h+7)//8);cp.end()
    device.queue.submit([enc.finish()]);
    if (j+1)%a.tile_batch==0 or j+1==len(tiles):device.queue.on_submitted_work_done_sync();compute_waits+=1
   if (i+1)%a.batch==0 or i==a.samples-1:
    struct.pack_into('<ff',params,42*4,0.,0.);device.queue.write_buffer(u,0,params)
    for j in range(0,len(tiles),a.post_tile_batch):
     enc=device.create_command_encoder();rp=enc.begin_render_pass(color_attachments=[{'view':tex.create_view(),'load_op':'clear' if j==0 else 'load','store_op':'store','clear_value':(0,0,0,1)}]);rp.set_pipeline(render);rp.set_bind_group(0,post_group)
     for x,y,w,h in tiles[j:j+a.post_tile_batch]:rp.set_scissor_rect(x,y,w,h);rp.draw(3)
     rp.end();device.queue.submit([enc.finish()]);device.queue.on_submitted_work_done_sync();post_passes+=1
   if a.compare_reconstruction and i+1 in (8,24,a.samples):
    original=struct.unpack_from('<f',params,71*4)[0]
    accum_before=bytes(device.queue.read_buffer(acc))
    for detail in (0.,.5,1.):
     struct.pack_into('<f',params,71*4,detail);struct.pack_into('<ff',params,42*4,0.,0.);device.queue.write_buffer(u,0,params)
     st=time.perf_counter();enc=device.create_command_encoder();rp=enc.begin_render_pass(color_attachments=[{'view':tex.create_view(),'load_op':'clear','store_op':'store','clear_value':(0,0,0,1)}]);rp.set_pipeline(render);rp.set_bind_group(0,post_group);rp.draw(3);rp.end();device.queue.submit([enc.finish()]);device.queue.on_submitted_work_done_sync()
     buf=np.frombuffer(device.queue.read_texture({'texture':tex},{'bytes_per_row':a.width*4,'rows_per_image':a.height},(a.width,a.height,1)),dtype=np.uint8).reshape(a.height,a.width,4)
     path=a.output/f'spp-{i+1}-detail-{detail:.1f}.png';Image.fromarray(buf).save(path)
     reconstruction.append(dict(samples=i+1,detail=detail,image=path.name,accum_sha256=hashlib.sha256(accum_before).hexdigest(),postSeconds=time.perf_counter()-st))
    assert bytes(device.queue.read_buffer(acc))==accum_before
    struct.pack_into('<f',params,71*4,original);device.queue.write_buffer(u,0,params)
    # Restore regular presentation, never substitute candidate for baseline.
    enc=device.create_command_encoder();rp=enc.begin_render_pass(color_attachments=[{'view':tex.create_view(),'load_op':'clear','store_op':'store','clear_value':(0,0,0,1)}]);rp.set_pipeline(render);rp.set_bind_group(0,post_group);rp.draw(3);rp.end();device.queue.submit([enc.finish()]);device.queue.on_submitted_work_done_sync()
   samples.append(time.perf_counter()-t);print('Sample',i+1,round(samples[-1],3),'s',flush=True)
  x=np.frombuffer(device.queue.read_buffer(acc),dtype=np.float32).reshape(a.height,a.width,4);all_guides=np.frombuffer(device.queue.read_buffer(guides),dtype=np.float32);g=all_guides[:a.width*a.height*4].reshape(a.height,a.width,4)
  assert np.isfinite(x).all() and np.isfinite(g).all(), 'non-finite sample or guide';assert (x[:,:,3]==a.samples).all(),'incorrect accumulated sample count';assert (g[:,:,3]>0).any(),'scene rays all missed'
  rgba=np.frombuffer(device.queue.read_texture({'texture':tex},{'bytes_per_row':a.width*4,'rows_per_image':a.height},(a.width,a.height,1)),dtype=np.uint8).reshape(a.height,a.width,4)
  assert rgba[:,:,:3].std()>2, 'image is blank';path=a.output/'frame.png';Image.fromarray(rgba).save(path)
  probe=None
  if (tmp/'probe-indices').exists():
   indices=np.frombuffer((tmp/'probe-indices').read_bytes(),dtype=np.uint32);expected=np.frombuffer((tmp/'probe-hits').read_bytes(),dtype=np.uint8)>0;actual=g.reshape(-1,4)[indices,3]>0
   probe={'pixelCount':int(len(indices)),'expectedHitPixels':int(expected.sum()),'gpuHitPixels':int(actual.sum()),'matches':int((expected==actual).sum())}
   if a.compat:
    compact=all_guides[a.width*a.height*4:].reshape(-1,4)[:,3];full=g.reshape(-1,4)[indices,3];assert np.array_equal(compact,full),'compact probe mismatches full first-hit guide';probe['compactMatches']=int((compact==full).sum())
  diagnostic_report=None
  if a.diagnostics:
   assert probe and probe['matches']==probe['pixelCount'],'GPU diagnostic probe does not match expected geometry'
   assert ((g[:,:,3]>0)|(g[:,:,3]==-1)).all(),'invalid first-hit depths'
   av=np.frombuffer(device.queue.read_buffer(aux),dtype=np.float32).reshape(6,a.height,a.width,4)
   assert np.isfinite(av).all(),'non-finite diagnostic values'
   (a.output/'guides.bin').write_bytes(g.astype('<f4',copy=False).tobytes());(a.output/'aux.bin').write_bytes(av.astype('<f4',copy=False).tobytes());(a.output/'radiance.bin').write_bytes(x.astype('<f4',copy=False).tobytes())
   hit=g[:,:,3]>0
   sum_error=float(np.max(np.abs(av[3,:,:,:3]+av[4,:,:,:3]+av[5,:,:,:3]-x[:,:,:3])))
   specular_excess=float(np.max(av[5,:,:,3]-av[3,:,:,:3]@np.array([.2126,.7152,.0722],dtype=np.float32)))
   assert sum_error<1e-4,'diagnostic radiance decomposition does not reproduce physical Lit'
   assert specular_excess<1e-4,'diagnostic primary direct specular exceeds total direct light'
   diagnostic_report={'auxLayers':6,'guidesShape':list(g.shape),'auxShape':list(av.shape),'finite':True,'guides':'guides.bin','aux':'aux.bin','radiance':'radiance.bin','encoding':'little-endian float32, row-major, layer-major aux','auxSha256':hashlib.sha256(av.tobytes()).hexdigest(),'hitPixels':int(hit.sum()),'missPixels':int((~hit).sum()),'layers':['albedo RGB / luminance moment','shading normal XYZ / roughness','metallic / material kind / ray count / triangle tests','direct RGB / node tests','indirect RGB / 0','remaining RGB / primary direct specular luminance'],'radianceSumMaxAbsError':sum_error,'specularExcessMax':specular_excess}
  report={'traversal':'threaded-compat' if a.compat else 'stack-bvh','traversalDetail':'directional-xz-ropes' if a.directional else 'parent-near-first' if a.near else 'escape-left-first' if a.compat else 'stack-near-first','tileSize':a.tile if a.compat else None,'tilesPerSample':len(tiles),'tileBatch':a.tile_batch,'postTileBatch':a.post_tile_batch,'computeWaits':compute_waits,'postPasses':post_passes,'geometryProbe':probe,'backend':'wgpu-native (not web browser)','adapter':info,'film':a.film,'time':a.time,'resolution':[a.width,a.height],'samples':a.samples,'scene':scene,'pack_seconds':pack_s,'sample_seconds':samples,'presentation_batch':a.batch,'finite_accum':True,'accum_sha256':hashlib.sha256(x.tobytes()).hexdigest(),'exact_sample_count':True,'hit_fraction':float((g[:,:,3]>0).mean()),'image_std':float(rgba[:,:,:3].std()),'image':'frame.png','physical_gpu_user_verified':False};
  if diagnostic_report is not None:report['diagnostics']=diagnostic_report
  if a.compare_reconstruction:report['reconstructionComparison']=reconstruction;report['comparisonTimingNote']='Sample timings include experimental additional postfilter captures; not throughput benchmark.'
  (a.output/'report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2),flush=True)
if __name__=='__main__':main()
