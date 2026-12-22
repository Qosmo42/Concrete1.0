import unittest
from app import app
from evaluate import task,scenarios,privacy,plan

class Checks(unittest.TestCase):
    def test_six(self):
        self.assertEqual(len(scenarios()),6)

    def test_overlap(self):
        for h in (9,10):
            with self.assertRaises(ValueError):
                plan([task('固定',8,120,10,True),task('固定二',h,60,12,True)])

    def test_sleep(self):
        for h in (6,23):
            with self.assertRaises(ValueError):
                plan([task('休息',h,60,h+1,True)])

    def test_priority(self):
        a=task('A',8,60,9)
        b=dict(a,name='B',priority=5)
        self.assertEqual(plan([a,b])['rows'][0]['name'],'B')

    def test_mask(self):
        self.assertEqual(privacy(),dict(total=10,missed=['和虛構甲同行'],over=[]))

    def test_api(self):
        c=app.test_client()
        d=dict(week='2026-12-14',query='插畫',keywords='虛構大學',gap=30,wake='07:00',bed='23:00',
               tasks=[task('期末複習／虛構大學',12,90,17,day=5),task('家教 聯絡人：測試甲',10,90,12,True,False,5)],selected=[])
        p=c.post('/preview',json=d).get_json()
        self.assertEqual(p['fair'][0]['event_id'],'DEV006')
        self.assertNotIn('測試甲',str(p))
        self.assertEqual(len(c.post('/plan',json=d).json['rows']),2)
        for key in ('DEV015','DEV010','DEV011','DEV020'):
            self.assertEqual(c.post('/plan',json=dict(d,selected=[key])).status_code,400)
        d['selected']=['DEV006']
        self.assertEqual([x['start']-7200 for x in c.post('/plan',json=d).json['rows']],[600,720,840])
        d['gap']=60
        self.assertEqual(len(c.post('/plan',json=d).json['missing']),1)
