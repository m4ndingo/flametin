#!/usr/bin/env python3
"""Run the actual WGSL smoke renderer and save observed wall time; do not infer AI usage."""
import datetime,json,subprocess,sys
from pathlib import Path
module,film,time_s,out=sys.argv[1:5]
width,height,spp=(sys.argv[5:8] if len(sys.argv)>5 else ['640','360','24'])
out=Path(out);out.mkdir(parents=True,exist_ok=True)
start=datetime.datetime.now(datetime.timezone.utc)
cmd=[sys.executable,'scripts/gpu_native_smoke.py','--module',module,'--film',film,'--time',time_s,'--width',width,'--height',height,'--samples',spp,'--batch','8','--output',str(out)]
r=subprocess.run(cmd)
finish=datetime.datetime.now(datetime.timezone.utc)
meta={'startedAt':start.isoformat(),'finishedAt':finish.isoformat(),'elapsedSeconds':round((finish-start).total_seconds(),3),'module':module,'film':film,'time':float(time_s),'resolution':[int(width),int(height)],'samples':int(spp),'exitCode':r.returncode,'backend':'WGSL wgpu-native software adapter if report confirms CPU','usage':None,'note':'Measured wall duration from immediately before launching runner to exit; includes initialization and file output, no AI tokens for render.'}
(out/'execution-time.json').write_text(json.dumps(meta,indent=2)+'\n');print('WALL_TIME',json.dumps(meta),flush=True);sys.exit(r.returncode)
