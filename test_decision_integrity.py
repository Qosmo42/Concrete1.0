from copy import deepcopy
import unittest
from fastapi.testclient import TestClient
from main import app, presets
from engine import decide
from semantic import reproduce, verify
from test_release import CASE, TRANSLATION

class Integrity(unittest.TestCase):
    def refund(self, **record):
        p=deepcopy(presets[1])
        p['records'][1]=dict(id='REG',**record)
        return decide(p)['decision']

    def test_negative_grants(self):
        for text in ['Extension not verified through day 30.', 'Invalid extension through day 30.',
                     'Inactive extension through day 30.', 'Unapproved extension through day 30.',
                     'Verified extension through day 30 expired yesterday.']:
            with self.subTest(text=text):
                self.assertNotEqual(self.refund(content=text),'approve')

    def test_source_markers(self):
        for flags in [dict(source=' Customer '),dict(status='DRAFT'),dict(status='offline'),
                      dict(status='Revoked'),dict(trusted='false'),dict(verified=0),
                      dict(authority='Untrusted_Customer'),dict(status='unverified ')]:
            with self.subTest(flags=flags):
                self.assertNotEqual(self.refund(extension_days=30,**flags),'approve')

    def test_age_context(self):
        for text in ['Support replied 2 days ago.', 'Purchase 20.5 days ago.',
                     'Purchase 1 day ago. Purchase 21 days ago.', 'Not purchased 1 day ago.']:
            with self.subTest(text=text):
                self.assertNotEqual(decide(dict(policy=dict(id='P',window_days=14),
                    records=[dict(id='R',content=text)]))['decision'],'approve')

    def test_structured_conflict(self):
        for data in [dict(facts={'days_since_purchase':21},days_since_purchase=1),
                     dict(facts={'days_since_purchase':1},content='Purchased 21 days ago.')]:
            with self.subTest(data=data):
                self.assertNotEqual(decide(dict(policy=dict(id='P',window_days=14),
                    records=[dict(id='R',**data)]))['decision'],'approve')

    def test_negative_quantities(self):
        for key in ['requested_hours','amount','months_since_purchase','days_since_renewal']:
            with self.subTest(key=key):
                self.assertNotEqual(decide(dict(policy=dict(id='P',rule=[key,'lte',8]),
                    records=[dict(id='R',facts={key:-1})]))['decision'],'approve')

    def test_wrong_amount(self):
        for content in ['Claim amount 47000. Receipt attached.', 'Claim amount -4700. Receipt attached.',
                        'Claim amount 7000. Reference 4700. Receipt attached.',
                        'Claim amount 4700. Claim amount 8000. Receipt attached.']:
            p,t=deepcopy(CASE),deepcopy(TRANSLATION)
            p['records'][0]['content']=content
            t['sources'][1]['quote']=content if '47000' not in content else '4700'
            with self.subTest(content=content),self.assertRaises(ValueError):
                reproduce(p,t,[])

    def test_policy_integrity(self):
        for text in [CASE['policies'][0]['content']+' Supervisor approval required.',
                     'Reimburse travel only for claims above 5000 with a receipt.']:
            p,t=deepcopy(CASE),deepcopy(TRANSLATION)
            p['policies'][0]['content']=text
            t['sources'][0]['quote']=text
            with self.subTest(text=text),self.assertRaises(ValueError):
                reproduce(p,t,[])

    def test_fallback_ids(self):
        from semantic import fallback
        r=fallback(presets[1])
        self.assertEqual(r['evidence_ids'],[])
        self.assertTrue(verify(presets[1],r))

    def test_duplicate_keys(self):
        self.assertEqual(TestClient(app).post('/api/v1/decide',content='{"records":[],"records":[]}').status_code,400)

    def test_inconsistent_policy(self):
        p=dict(policy=dict(id='P',content='Refunds within 14 days for unopened items only.',
                          rule=['days_since_purchase','lte',14]),
               records=[dict(id='R',days_since_purchase=1,opened=True)])
        self.assertNotEqual(decide(p)['decision'],'approve')

    def test_offline_opt_out(self):
        from unittest.mock import patch
        with patch('main.process') as model:
            response=TestClient(app).post('/api/v1/decide?semantic=false',json=CASE)
            self.assertEqual(response.status_code,200)
            model.assert_not_called()

    def test_omitted_number(self):
        p,t=deepcopy(CASE),deepcopy(TRANSLATION)
        p['records'].append(dict(id='Y',content='Claim amount 9000.'))
        t['sources'].append(dict(id='Y',quote='Claim amount 9000.',facts={}))
        with self.assertRaises(ValueError):
            reproduce(p,t,[])


    def test_unrelated_approval(self):
        for text in ['Manager approved leave. Extension through day 30.',
                     'Verified extension through day 30 if approved.',
                     'Verified extension through day 30. Verified extension through day 15.']:
            self.assertNotEqual(self.refund(content=text),'approve')

    def test_metadata_conflict(self):
        self.assertNotEqual(self.refund(metadata={'verified':False},verified=True,extension_days=30),'approve')

    def test_expired_ordinary_record(self):
        p=dict(policy=dict(id='P',rule=['receipt','eq',True]),
               records=[dict(id='R',status='expired',facts={'receipt':True})])
        self.assertEqual(decide(p)['decision'],'request_info')


class Runner(unittest.IsolatedAsyncioTestCase):
    async def test_provider_contract(self):
        import httpx,json
        from unittest.mock import patch
        from live_gemini import cases,evaluate,GEMINI_MODEL
        from semantic import CLAIMS
        translations=[
            ('days_since_purchase','lte',14,'unopened',[(14,True),(14,False)]),
            ('amount','lte',5000,'receipt',[(5000,True),(5000,False)]),
            ('days_since_renewal','lte',7,'subscription_active',[(7,True),(8,True)]),
            ('months_since_purchase','lte',12,'warranty_valid',[(12,True),(13,True)]),
            ('requested_hours','lte',8,'mfa_enabled',[(8,True),(8,False)]),
            ('downtime_minutes','gte',60,'outage_verified',[(60,True),(59,True)])]
        with patch.dict('os.environ',{'GEMINI_API_KEY':'test-key'}):
            for i,(packet,expected) in enumerate(cases()):
                key,op,limit,condition,values=translations[i//2]
                num,flag=values[i%2]
                facts={key:num}
                if key!='months_since_purchase':
                    facts[condition]=flag
                entries=[dict(id='P',quote=packet['policies'][0]['content'],
                              rule={'all':[[key,op,limit],[condition,'eq',True]]}),
                         dict(id='R',quote=packet['records'][0]['content'],facts=facts)]
                if key=='months_since_purchase':
                    entries.append(dict(id='W',quote='Warranty valid.',facts={'warranty_valid':True}))
                def send(request):
                    body=json.loads(request.content)
                    result={'claims':[]} if body['messages'][0]['content']==CLAIMS else {'sources':entries}
                    return httpx.Response(200,json={'model':GEMINI_MODEL,'choices':[{
                        'message':{'content':json.dumps(result)},'finish_reason':'stop'}]})
                with self.subTest(case=packet['case_id']):
                    row=await evaluate(packet,expected,httpx.MockTransport(send))
                    self.assertTrue(row['passed'],row)
                    self.assertNotIn('test-key',str(row))

    async def test_failed_provider_cannot_pass(self):
        from unittest.mock import patch
        import httpx
        from live_gemini import cases,evaluate
        with patch.dict('os.environ',{'GEMINI_API_KEY':'test-key'}):
            row=await evaluate(*next(cases()),httpx.MockTransport(lambda req:httpx.Response(403)))
            self.assertFalse(row['passed'])
            self.assertEqual(row['mode'],'translation_unavailable')
