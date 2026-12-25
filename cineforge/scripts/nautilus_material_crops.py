from PIL import Image,ImageDraw
from pathlib import Path
import hashlib,json,sys
root=Path('proof/research/nautilus');out=root/'material-comparison';out.mkdir(exist_ok=True)
paths=[root/'revision1/frame.png',Path(sys.argv[1])]
ims=[Image.open(p).convert('RGB') for p in paths];assert all(i.size==(640,360) for i in ims)
for label,im in zip(('before','after'),ims):
 for name,box in [('crown',(145,16,360,155)),('mouth',(245,142,520,304))]:im.crop(box).save(out/f'{label}-{name}.png')
full=Image.new('RGB',(1280,390),(22,26,31));d=ImageDraw.Draw(full)
for j,(label,im) in enumerate(zip(('ANTES','DESPUES'),ims)):d.text((j*640+12,8),label,fill='white');full.paste(im,(j*640,30))
full.save(out/'comparison-full.png')
for name,box in [('crown',(145,16,360,155)),('mouth',(245,142,520,304))]:
 w,h=(box[2]-box[0])*2,(box[3]-box[1])*2;sheet=Image.new('RGB',(2*w,h+28),(22,26,31));d=ImageDraw.Draw(sheet)
 for j,(label,im) in enumerate(zip(('ANTES · 2x','DESPUES · 2x'),ims)):d.text((j*w+8,7),label,fill='white');sheet.paste(im.crop(box).resize((w,h),Image.Resampling.NEAREST),(j*w,28))
 sheet.save(out/f'comparison-{name}-2x.png')
(out/'image-provenance.json').write_text(json.dumps({'sources':[{'path':str(p),'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in paths],'crops':{'crown':[145,16,360,155],'mouth':[245,142,520,304]},'note':'Real native PNGs, unmodified native crops and nearest-neighbor 2x only for inspection; no aesthetic metric.'},indent=2))
