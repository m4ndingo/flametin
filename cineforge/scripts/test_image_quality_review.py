import tempfile,unittest
from pathlib import Path
from PIL import Image
from image_quality_review import metrics,run
class ImageQuality(unittest.TestCase):
 def test_diagnostics_and_no_false_approval(self):
  with tempfile.TemporaryDirectory() as d:
   d=Path(d)
   for name,color in [('p',(255,255,255)),('r',(128,0,0)),('f',(12,12,12))]:
    Image.new('RGB',(20,20),color).save(d/(name+'.png'))
   r=run({'P':d/'p.png','R':d/'r.png','F':d/'f.png'},d/'review',[{'label':'subject','box':[.2,.2,.8,.8]}],'Matched P/R; F independent')
   self.assertEqual(r['status'],'unreviewed')
   self.assertEqual(r['regions'][0]['metrics']['P']['bright_fraction'],1)
   self.assertEqual(r['regions'][0]['metrics']['R']['mean_saturation'],1)
   self.assertNotIn('F',r['regions'][1]['metrics'])
 def test_reference_optional_and_size_check(self):
  with tempfile.TemporaryDirectory() as d:
   d=Path(d);Image.new('RGB',(10,10)).save(d/'a.png');Image.new('RGB',(12,10)).save(d/'b.png')
   with self.assertRaises(ValueError):run({'P':d/'a.png','R':d/'b.png'},d/'bad',[{'label':'a','box':[0,0,1,1]}],'test')
   r=run({'P':d/'a.png','R':d/'a.png'},d/'ok',[{'label':'a','box':[0,0,1,1]}],'test')
   self.assertEqual(r['regions'][0]['metrics']['R']['dark_fraction'],1)
if __name__=='__main__':unittest.main()
