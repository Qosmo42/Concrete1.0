import unittest
from datetime import date
from culture import parse
from quick import timing
from app import app

class Workflow(unittest.TestCase):
    def test_explicit_times(self):
        t=timing('週六下午兩點到四點打球')
        self.assertEqual((t['day'],t['at'],t['minutes']),(5,840,120))
        self.assertTrue(t['fixed'])

    def test_unknown_length(self):
        self.assertIsNone(timing('週三晚上七點聚餐')['minutes'])
        self.assertIsNone(timing('明天晚上七點聚餐',0)['day'])

    def test_deadline(self):
        t=timing('週五晚上八點前完成複習90分鐘')
        self.assertFalse(t['fixed'])
        self.assertEqual((t['day'],t['due'],t['minutes']),(4,1200,90))

    def test_open_data(self):
        slot=dict(time='2026/12/19 10:00:00',endTime='2026/12/19 13:00:00',locationName='模擬場地')
        record=dict(title='模擬音樂會',sourceWebPromote='javascript:test',showInfo=[slot,slot,{},dict(slot,endTime='2026/12/20 01:00:00')])
        items=parse([record],date(2026,12,19))
        self.assertEqual(len(items),1)
        self.assertEqual(items[0]['source_url'],'https://data.gov.tw/dataset/6013')
        self.assertFalse(parse([record],date(2026,12,20)))

    def test_quick_limit(self):
        response=app.test_client().post('/quick',json={'text':'；'.join(['模擬']*6),'keywords':''})
        self.assertEqual(response.status_code,400)
