#!/usr/bin/env python3
"""CineForge physically based optional offline film export.
Uses Blender CPU Cycles with calculated CineForge mesh data, not external scene assets.
The backend is not the WebGL renderer; benchmarks are reported separately.
"""
import argparse,hashlib,json,pathlib,subprocess,tempfile,time,shutil
from fractions import Fraction
ROOT=pathlib.Path(__file__).resolve().parents[1]
def main():
 p=argparse.ArgumentParser(description=__doc__)
 p.add_argument('--film',required=True);p.add_argument('--module');p.add_argument('--output',required=True);p.add_argument('--width',type=int,default=1280);p.add_argument('--height',type=int,default=720);p.add_argument('--samples',type=int,default=24);p.add_argument('--threads',type=int,default=8)
 p.add_argument('--start',type=float,default=0);p.add_argument('--duration',type=float);p.add_argument('--fps',type=int);p.add_argument('--keep-frames',action='store_true');p.add_argument('--blender',default='blender')
 p.add_argument('--sky-style',choices=['physical','dusk'],default='physical')
 p.add_argument('--clamp-indirect',type=float,default=3.);p.add_argument('--sky-strength',type=float,default=.4);p.add_argument('--sun-scale',type=float,default=.85);p.add_argument('--sun-elevation',type=float)
 p.add_argument('--exposure',type=float,default=-.4);p.add_argument('--fog',action='store_true');p.add_argument('--fog-scale',type=float,default=.16)
 p.add_argument('--guided-denoise',action=argparse.BooleanOptionalAction,default=True);p.add_argument('--diagnostic',action='store_true',help='Explicitly allow low-sample/resolution/rate preview; not final cinematography.');p.add_argument('--post-denoise',type=float,default=0);p.add_argument('--denoise',action='store_true');p.add_argument('--no-glow',action='store_true')
 a=p.parse_args();out=pathlib.Path(a.output).resolve();out.parent.mkdir(parents=True,exist_ok=True)
 if out.exists():raise SystemExit('Output exists; choose a fresh name.')
 meta_cmd=['node','--input-type=module','-e',"import {pathToFileURL} from 'node:url'; const m=await import(pathToFileURL(process.argv[2]||'./examples/films.js')); const f=(m.films||[m.film||m.default]).find(x=>x?.id===process.argv[1]); if(!f)throw Error('Unknown film');console.log(JSON.stringify({duration:f.duration,fps:f.fps}));",a.film,a.module or '']; meta=json.loads(subprocess.check_output(meta_cmd,cwd=ROOT))
 duration=a.duration if a.duration is not None else meta['duration']-a.start;fps=a.fps or meta['fps'];count=round(duration*fps)
 if count<=0 or abs(duration*fps-count)>1e-6 or a.start<0 or a.start+duration>meta['duration']+1e-6 or a.samples<=0:raise SystemExit('Invalid export interval or samples')
 low_quality=a.samples<12 or a.width<640 or a.height<360 or fps<24
 if low_quality and not a.diagnostic:raise SystemExit('Low-quality physical clip requires --diagnostic (minimum 640x360, 12 samples, 24fps for normal export).')
 if low_quality:print('DIAGNOSTIC quality: not a cinematic-quality film',flush=True)
 work=pathlib.Path(tempfile.mkdtemp(prefix='cineforge-cycles-'));frames=work/'frames';frames.mkdir()
 try:
  start=time.perf_counter()
  scene_cmd=['node',str(ROOT/'scripts/cycles_export_scene.js'),a.film,str(a.start),str(count),str(fps)]
  if a.module:scene_cmd.append(str(pathlib.Path(a.module).resolve()))
  with (work/'scene.json').open('wb') as f:subprocess.run(scene_cmd,cwd=ROOT,stdout=f,check=True)
  prep=time.perf_counter()-start;start=time.perf_counter()
  cmd=[a.blender,'-b','-t',str(a.threads),'-P',str(ROOT/'scripts/cycles_render.py'),'--','--input',str(work/'scene.json'),'--output',str(frames),'--width',str(a.width),'--height',str(a.height),'--samples',str(a.samples)]
  cmd += ['--sky-style',a.sky_style,'--sky-strength',str(a.sky_strength),'--sun-scale',str(a.sun_scale),'--clamp-indirect',str(a.clamp_indirect),'--exposure',str(a.exposure)]
  if a.sun_elevation is not None:cmd += ['--sun-elevation',str(a.sun_elevation)]
  if a.fog:cmd += ['--fog','--fog-scale',str(a.fog_scale)]
  if a.guided_denoise:cmd += ['--guided-denoise']
  elif a.post_denoise>0:cmd += ['--post-denoise',str(a.post_denoise)]
  if a.denoise:cmd += ['--denoise']
  if a.no_glow:cmd += ['--no-glow']
  subprocess.run(cmd,cwd=ROOT,check=True)
  render=time.perf_counter()-start;pngs=sorted(x for x in frames.glob('*.png') if ('-denoised' in x.stem)==(a.guided_denoise or a.post_denoise>0))
  if len(pngs)!=count:raise RuntimeError(f'Expected {count} frames, got {len(pngs)}')
  hashes={hashlib.sha256(x.read_bytes()).hexdigest() for x in pngs}
  ordered=work/'ordered';ordered.mkdir()
  for i,path in enumerate(pngs):path.rename(ordered/f'{i:06d}.png')
  start=time.perf_counter()
  subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-n','-framerate',str(fps),'-i',str(ordered/'%06d.png'),'-an','-c:v','libx264','-preset','fast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',str(out)],check=True)
  encode=time.perf_counter()-start
  probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_entries','stream=codec_type,codec_name,width,height,avg_frame_rate,duration,nb_read_frames','-of','json',str(out)]))
  if len(probe['streams'])!=1: raise RuntimeError('Unexpected streams')
  v=probe['streams'][0]
  if v['codec_type']!='video' or v['width']!=a.width or v['height']!=a.height or int(v['nb_read_frames'])!=count or abs(float(v['duration'])-duration)>1e-5 or float(Fraction(v['avg_frame_rate']))!=fps:raise RuntimeError('Verification failed: '+str(v))
  subprocess.run(['ffmpeg','-v','error','-i',str(out),'-f','null','-'],check=True)
  report={'backend':'Blender Cycles CPU offline','film':a.film,'start':a.start,'duration':duration,'fps':fps,'resolution':[a.width,a.height],'samples':a.samples,'diagnostic_quality':bool(low_quality or a.diagnostic),'denoise_method':'guide-aware linear spatial a-trous' if a.guided_denoise else ('FFmpeg spatial NLM' if a.post_denoise else ('OIDN' if a.denoise else 'none')),'look':{'sky_style':a.sky_style,'sky_strength':a.sky_strength,'sun_scale':a.sun_scale,'clamp_indirect':a.clamp_indirect,'sun_elevation':a.sun_elevation,'exposure':a.exposure,'fog':a.fog,'fog_scale':a.fog_scale,'post_denoise':a.post_denoise,'guided_denoise':a.guided_denoise},'source_unique_frames':len(hashes),'scene_export_seconds':round(prep,3),'render_seconds':round(render,3),'encode_seconds':round(encode,3),'stream':v,'full_decode':'passed','audio':'none'}
  out.with_suffix('.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2),flush=True)
 finally:
  if not a.keep_frames:shutil.rmtree(work)
  else:print('Source directory:',work)
if __name__=='__main__':main()
