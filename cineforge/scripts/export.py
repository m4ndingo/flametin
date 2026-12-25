#!/usr/bin/env python3
"""Deterministic silent film export. Requires Python Playwright, Chromium and FFmpeg.
Starts a local loopback server and exports PNG frames with deterministic scene time.
"""
from fractions import Fraction
import argparse, base64, functools, json, os, pathlib, shutil, subprocess, threading, time, urllib.parse, hashlib
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
def main():
    p=argparse.ArgumentParser()
    p.add_argument('--film',required=True);p.add_argument('--module');p.add_argument('--width',type=int,default=1280);p.add_argument('--height',type=int,default=720)
    p.add_argument('--output',required=True);p.add_argument('--fps',type=int);p.add_argument('--duration',type=float)
    p.add_argument('--quality',choices=['draft','auto','cine'],default='cine');p.add_argument('--chromium',default=shutil.which('chromium') or shutil.which('chromium-browser'))
    p.add_argument('--start',type=float,default=0);p.add_argument('--software',action='store_true');p.add_argument('--keep-frames',action='store_true')
    a=p.parse_args()
    output=pathlib.Path(a.output).resolve();output.parent.mkdir(parents=True,exist_ok=True)
    if output.exists(): raise SystemExit('Output exists; choose a fresh name.')
    folder=output.parent/(output.stem+'-frames');folder.mkdir(exist_ok=False)
    server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=str(ROOT)));threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            flags=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader']
            if a.software:flags+=['--use-angle=swiftshader','--use-gl=angle']
            browser=pw.chromium.launch(headless=True,executable_path=a.chromium,args=flags)
            page=browser.new_page(viewport={'width':a.width,'height':a.height},device_scale_factor=1)
            errors=[];page.on('pageerror',lambda e: errors.append(str(e)))
            query={'film':a.film,'quality':a.quality,'ui':0,'w':a.width,'h':a.height}
            if a.module:query['module']=a.module
            page.goto(f'http://127.0.0.1:{server.server_port}/?'+urllib.parse.urlencode(query))
            page.wait_for_function('window.cineforge && window.cineforge.ready',timeout=30000)
            metadata=page.evaluate('''() => ({duration:window.cineforge.state.film?.duration ?? window.cineforge.state.duration,fps:window.cineforge.state.film?.fps ?? window.cineforge.state.fps})''')
            duration=a.duration if a.duration is not None else metadata['duration']-a.start
            fps=a.fps or metadata['fps'] or 24;count=round(duration*fps)
            if count<=0 or abs(duration*fps-count)>1e-6 or a.start<0 or a.start+duration>metadata['duration']+1e-6: raise ValueError(f'Invalid export interval {a.start} + {duration}; scene: {metadata}')
            page.evaluate('''([w,h]) => {if(!window.cineforge.resize(w,h))throw Error('Resize/render failed')}''',[a.width,a.height])
            times=[]; hashes=set()
            for i in range(count):
                begin=time.perf_counter()
                data=page.evaluate('''t => {if(!window.cineforge.setTime(t))throw Error('Frame render failed');return window.cineforge.getCanvas().toDataURL('image/png').split(',')[1]}''',a.start+i/fps)
                raw=base64.b64decode(data);hashes.add(hashlib.sha256(raw).hexdigest());(folder/f'{i:06d}.png').write_bytes(raw)
                times.append(time.perf_counter()-begin)
                if i%max(1,fps)==0:print(f'frame {i+1}/{count}',flush=True)
            browser.close()
            if errors: raise RuntimeError(errors)
        subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-n','-framerate',str(fps),'-i',str(folder/'%06d.png'),'-an','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',str(output)],check=True)
        proof=subprocess.check_output(['ffprobe','-v','error','-count_frames','-select_streams','v:0','-show_entries','stream=codec_name,width,height,avg_frame_rate,nb_read_frames,duration','-of','json',str(output)],text=True)
        stream=json.loads(proof)['streams'][0]
        if (int(stream['nb_read_frames'])!=count or stream['width']!=a.width or stream['height']!=a.height or abs(float(stream['duration'])-duration)>1/fps/10 or abs(float(Fraction(stream['avg_frame_rate']))-fps)>1e-6):raise RuntimeError('Output verification failed: '+proof)
        stat={'distinct_source_frames':len(hashes),'verified':stream,'render_seconds':sum(times),'per_frame_median_seconds':sorted(times)[len(times)//2],'software_requested':a.software,'film':a.film,'start':a.start}
        output.with_suffix('.json').write_text(json.dumps(stat,indent=2));print(json.dumps(stat,indent=2))
        if not a.keep_frames:shutil.rmtree(folder)
    finally:server.shutdown()
if __name__=='__main__':main()
