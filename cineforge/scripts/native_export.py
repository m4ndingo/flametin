#!/usr/bin/env python3
"""Offline silent render verification using CineForge's real shader sources.
Linux Mesa EGL/GLES required. Does not benchmark a browser or mobile GPU.
"""
import argparse, hashlib, json, pathlib, shutil, subprocess, sys, tempfile, time
from fractions import Fraction
ROOT=pathlib.Path(__file__).resolve().parents[1]
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--film',required=True);p.add_argument('--output',required=True);p.add_argument('--width',type=int,default=1280);p.add_argument('--height',type=int,default=720)
    p.add_argument('--shadow',type=int,default=2048);p.add_argument('--duration',type=float);p.add_argument('--fps',type=int);p.add_argument('--start',type=float,default=0);p.add_argument('--keep-frames',action='store_true')
    a=p.parse_args()
    out=pathlib.Path(a.output).resolve();out.parent.mkdir(parents=True,exist_ok=True)
    if out.exists():raise SystemExit('Output already exists.')
    meta_cmd=['node','--input-type=module','-e',"import {films} from './examples/films.js'; const f=films.find(x=>x.id===process.argv[1]); if(!f)throw Error('Unknown film');console.log(JSON.stringify({duration:f.duration,fps:f.fps}));",a.film]
    meta=json.loads(subprocess.check_output(meta_cmd,cwd=ROOT))
    duration=a.duration if a.duration is not None else meta['duration']-a.start; fps=a.fps or meta['fps']; count=round(duration*fps)
    if count<=0 or abs(duration*fps-count)>1e-6 or a.start<0 or a.start+duration>meta['duration']+1e-6:raise SystemExit('Invalid frame interval.')
    folder=pathlib.Path(tempfile.mkdtemp(prefix='cineforge-native-'))
    try:
        cmd=[sys.executable,str(ROOT/'scripts/native_preview.py'),'--film',a.film,'--time',str(a.start),'--count',str(count),'--fps',str(fps),'--width',str(a.width),'--height',str(a.height),'--shadow',str(a.shadow),'--output',str(folder)]
        started=time.perf_counter(); result=subprocess.run(cmd,cwd=ROOT,text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
        elapsed=time.perf_counter()-started;print(result.stdout,flush=True)
        if result.returncode:raise RuntimeError('Native renderer failed.')
        if count==1:
            (folder/f'{a.film}.png').rename(folder/f'{a.film}-0000.png')
        frames=sorted(folder.glob(f'{a.film}-*.png'))
        if len(frames)!=count:raise RuntimeError(f'Expected {count} source frames, got {len(frames)}')
        hashes={hashlib.sha256(path.read_bytes()).hexdigest() for path in frames}
        start=time.perf_counter()
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-n','-framerate',str(fps),'-i',str(folder/(a.film+'-%04d.png')),'-an','-c:v','libx264','-preset','fast','-crf','19','-pix_fmt','yuv420p','-movflags','+faststart',str(out)],check=True)
        encode=time.perf_counter()-start
        probe=json.loads(subprocess.check_output(['ffprobe','-v','error','-count_frames','-show_entries','stream=codec_type,codec_name,width,height,avg_frame_rate,duration,nb_read_frames','-of','json',str(out)]))
        if len(probe['streams'])!=1: raise RuntimeError('Unexpected streams')
        v=probe['streams'][0]
        if v['codec_type']!='video' or v['width']!=a.width or v['height']!=a.height or int(v['nb_read_frames'])!=count or abs(float(v['duration'])-duration)>1e-5 or float(Fraction(v['avg_frame_rate']))!=fps:raise RuntimeError('Verification failed: '+str(v))
        subprocess.run(['ffmpeg','-v','error','-i',str(out),'-f','null','-'],check=True)
        report={'film':a.film,'start':a.start,'duration':duration,'fps':fps,'resolution':[a.width,a.height],'shadow':a.shadow,'source_unique_frames':len(hashes),'native_wall_seconds_including_setup':round(elapsed,3),'encode_seconds':round(encode,3),'renderer_output':result.stdout,'stream':v,'full_decode':'passed','audio':'none'}
        out.with_suffix('.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2),flush=True)
    finally:
        if not a.keep_frames:shutil.rmtree(folder)
        else:print('Source frames:',folder)
if __name__=='__main__':main()
