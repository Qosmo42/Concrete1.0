import unittest
from math import dist
from day4 import world, reconstruct, first_contact


class GeometryTests(unittest.TestCase):
    def test_flip(self):
        self.assertEqual(world([10,20],[20,40],10),[-1,2])

    def test_scale(self):
        data = dict(ramp=[[1,2],[5,5]])
        s = reconstruct(data, 50)
        self.assertEqual(s['pixels_per_m'],10)
        self.assertAlmostEqual(dist(*s['ramp_m']),0.5)
        self.assertNotIn('ball',s)
        with self.assertRaises(ValueError):
            reconstruct(data,0)

    def test_horizontal(self):
        hit = first_contact([0,0],[10,0],[5,4],1)
        self.assertEqual(hit['drop_m'],3)
        self.assertEqual(hit['point_m'],[5,0])

    def test_contact(self):
        hit = first_contact([0,3],[4,0],[2,5],1)
        x,y = hit['point_m']
        self.assertAlmostEqual(y,3-.75*x)
        self.assertAlmostEqual(dist(hit['center_m'],[x,y]),1)
        self.assertAlmostEqual(hit['drop_m'],2.25)
        self.assertAlmostEqual(4.905*hit['seconds']**2,2.25)

    def test_limits(self):
        self.assertEqual(first_contact([0,0],[2,0],[5,2],1)['status'],'outside_face')
        self.assertEqual(first_contact([0,0],[2,0],[1,.5],1)['status'],'not_clear')
