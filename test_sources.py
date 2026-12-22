import unittest
from app import app
from live_ai import grounded

class Sources(unittest.TestCase):
    def test_missing_fee(self):
        for answer in ('0元','00:30','免費','50元'):
            data,_=grounded('市集，演出至20:30。',dict(fee=answer,organizer='市集'))
            self.assertEqual(data,dict(fee='',organizer=''))

    def test_amount(self):
        post='晴空畫社主辦，報名費480元。'
        for answer,expected in [('480元','480元'),('480','480'),('80元',''),('0元','')]:
            data,_=grounded(post,dict(fee=answer,organizer='晴空畫社'))
            self.assertEqual(data,dict(fee=expected,organizer='晴空畫社'))

    def test_minimum(self):
        data,_=grounded('免費試吃，低消一杯。夏日音樂社邀你來玩（主辦單位未公布）。',dict(fee='0',organizer='夏日音樂社'))
        self.assertIn('低消',data['fee'])
        self.assertFalse(data['organizer'])

    def test_catalog(self):
        items=app.test_client().post('/catalog',json={}).json['items']
        self.assertEqual(len({x['event_id'] for x in items}),23)
        self.assertEqual(sum(bool(x['source_url']) for x in items),8)
        for item in items:
            if item['source_url']:
                self.assertTrue(item['source_url'].startswith('https://'))
                self.assertTrue(item['retrieved_date'])
                self.assertEqual(item['source_type'],'official_summary')
            else:
                self.assertTrue(item['source_type'].startswith('simulated'))
