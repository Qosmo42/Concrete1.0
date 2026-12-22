import unittest
from day5 import simulate


class Motion(unittest.TestCase):
    # A small independent scene, so tests work without the private photos.
    scene = dict(ramp_m=[[-.12,.05],[0,0]],ground_m=[[-.12,0],[0,0],[.05,0]],
                 ball=dict(center_m=[-.10,.08],radius_m=.015))

    def test_drop(self):
        result = simulate(self.scene)
        first = result['events']['ramp']
        gap = (.08*12-.10*5)/13-.015
        expected = (2*gap*13/12/9.81)**.5
        self.assertAlmostEqual(first, expected, delta=.001)
        self.assertLess(first,result['events']['ground'])
        self.assertLess(result['frames'][-1][-1],-1)

    def test_smooth(self):
        self.assertAlmostEqual(simulate(self.scene,friction=0)['frames'][-1][-1],0)

    def test_gravity(self):
        self.assertGreater(simulate(self.scene,gravity=1.62)['events']['ramp'],
                           simulate(self.scene)['events']['ramp'])
