import unittest
import numpy as np
from PIL import Image
from revision_region_review import image_stats,scale_stats,rgb_crop,same_pose_delta
class RegionMetrics(unittest.TestCase):
    def test_constant(self):
        for s in [1,2,4,8]:
            r=scale_stats(np.full((32,32),50.),s)
            self.assertEqual(r['gradientRms'],0)
            self.assertIsNone(r['orientationConcentration'])
    def test_stripes(self):
        a=np.tile(np.arange(32,dtype=float)*4,(32,1))
        r=scale_stats(a,1)
        self.assertAlmostEqual(r['gradientRms'],4)
        self.assertEqual(r['gradientAbsY'],0)
        self.assertEqual(r['orientationConcentration'],1)
        self.assertAlmostEqual(scale_stats(a.T,1)['gradientAbsY'],4)
    def test_frequencies(self):
        a=np.tile(np.arange(32)%2,(32,1)).astype(float)*255
        self.assertGreater(scale_stats(a,1)['gradientRms'],0)
        self.assertEqual(scale_stats(a,2)['gradientRms'],0)
    def test_crop_and_delta(self):
        a=Image.new('RGB',(20,10),(10,10,10));b=a.copy()
        b.putpixel((8,5),(100,10,10))
        c=rgb_crop(a,[.25,.2,.75,.9]);d=rgb_crop(b,[.25,.2,.75,.9])
        self.assertEqual(c.size,(10,7))
        self.assertEqual(same_pose_delta(c,d)['changedPixels'],1)
        self.assertEqual(same_pose_delta(c,d)['maxChannelDelta'],90)
        self.assertEqual(image_stats(c)['median'],10)
        with self.assertRaises(ValueError):rgb_crop(a,[0,0,1.1,1])
        with self.assertRaises(ValueError):same_pose_delta(a,c)
if __name__=='__main__':unittest.main()
