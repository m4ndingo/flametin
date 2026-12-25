#!/usr/bin/env python3
"""Document genuine GPU readback layers. Never synthesizes geometry/maps."""
import json,sys,pathlib,subprocess
from PIL import Image,ImageDraw,ImageFont
d=pathlib.Path(sys.argv[1]).resolve();subprocess.run(['node','scripts/export_diagnostic_atlas.js',str(d)],check=True)
m=json.loads((d/'atlas.json').read_text());w,h=m['width'],m['height']
f=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',16)
views=[('FINAL FÍSICO',Image.open(d/'frame.png').convert('RGB'))]
for v in m['views']:
 p=d/(v['id']+'.rgba');im=Image.frombytes('RGBA',(w,h),p.read_bytes()).convert('RGB');im.save(d/(v['id']+'.png'));p.unlink();views.append((v['label'],im))
cols=3;gap=5;header=30;title=33;rows=(len(views)+cols-1)//cols
canvas=Image.new('RGB',(cols*w+gap*(cols+1),rows*(h+header)+gap*(rows+1)+title),(12,17,23));draw=ImageDraw.Draw(canvas)
draw.text((10,7),f"CINEFORGE · Diagnóstico físico real / {w}×{h} / {m['samples']} spp",font=f,fill='white')
for i,(label,img) in enumerate(views):
 x=gap+(i%cols)*(w+gap);y=title+gap+(i//cols)*(h+header+gap)
 draw.text((x+4,y+3),label,font=f,fill='white');canvas.paste(img.resize((w,h)),(x,y+header))
canvas.save(d/'overview.jpg',quality=94)
print(json.dumps(m['stats'],ensure_ascii=False))
