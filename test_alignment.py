import unittest
from copy import deepcopy
from engine import decide
from semantic import reproduce, verify
from test_release import CASE, TRANSLATION


class AlignmentTests(unittest.TestCase):
    def test_item_alias_pair(self):
        for name,key in [('item_unopened','unopened'),('unopened','item_unopened')]:
            for condition,val,expected in [('Item opened.',False,'reject'),('Item unopened.',True,'approve')]:
                p='Only unopened items qualify.'
                packet=dict(policies=[dict(id='P',content=p)],records=[dict(id='R',content=condition)])
                tr=dict(sources=[dict(id='R',quote=condition,facts={key:val}),
                                 dict(id='P',quote=p,rule=[name,'eq',True])])
                result=reproduce(packet,tr,[])
                self.assertEqual(result['decision'],expected)
                self.assertTrue(verify(packet,result))

    def test_structured_alias(self):
        packet=dict(policies=[dict(id='P',rule=['item_unopened','eq',True])],
                    records=[dict(id='R',facts={'unopened':False})])
        self.assertEqual(decide(packet)['decision'],'reject')

    def test_numeric_drift(self):
        tr=deepcopy(TRANSLATION)
        tr['sources'][1]['facts']={'amount_usd':4700,'receipt':True}
        with self.assertRaises(ValueError):
            reproduce(CASE,tr,[])

    def test_conflicting_alias(self):
        tr=deepcopy(TRANSLATION)
        tr['sources'][1]['facts']['has_receipt']=False
        with self.assertRaises(ValueError):
            reproduce(CASE,tr,[])

    def test_missing_is_unknown(self):
        tr=deepcopy(TRANSLATION)
        tr['sources'][1]['facts'].pop('amount')
        result=reproduce(CASE,tr,[])
        self.assertEqual(result['decision'],'request_info')
        self.assertEqual(result['missing_fields'],['amount'])
