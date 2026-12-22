
import unittest
import engine
import semantic


class AuditRegressionTests(unittest.TestCase):
    # 1. Reproduced Failure #1: Unopened-only condition MUST NOT be silently ignored
    def test_unopened_condition_not_ignored(self):
        doc = {'id': 'POL-1', 'kind': 'policy', 'content': 'Refunds are allowed within 14 days for unopened items only.'}
        self.assertIn(['unopened','eq',True],engine.compile_policy(doc)['all'])
        res = engine.decide({
            'case_id': 'T-UNOPENED',
            'policies': [{'id': 'POL-1', 'content': doc['content']}],
            'records': [{'id': 'TXN-1', 'content': 'Purchased 5 days ago. Item opened.'}],
            'customer_message': 'Please refund my order.'
        })
        self.assertEqual(res['decision'], 'reject')
        self.assertEqual(res['reason_code'], 'INELIGIBLE')

    # 2. Reproduced Failure #2: Boolean grounding rejects receipt=True on "No receipt attached."
    def test_boolean_grounding_rejects_negated_receipt(self):
        docs = [
            {'id': 'POL-1', 'kind': 'policy', 'content': 'Refunds require a receipt.'},
            {'id': 'REC-1', 'kind': 'record', 'content': 'No receipt attached.'},
        ]
        bad = {'sources': [
            {'id': 'POL-1', 'quote': 'Refunds require a receipt.', 'rule': ['receipt', 'eq', True]},
            {'id': 'REC-1', 'quote': 'No receipt attached.', 'facts': {'receipt': True}},
        ]}
        with self.assertRaises(ValueError):
            semantic.compile_sources(docs, bad)

        good = {'sources': [
            {'id': 'POL-1', 'quote': 'Refunds require a receipt.', 'rule': ['receipt', 'eq', True]},
            {'id': 'REC-1', 'quote': 'No receipt attached.', 'facts': {'receipt': False}},
        ]}
        compiled = semantic.compile_sources(docs, good)
        self.assertEqual(compiled[1]['facts']['receipt'], False)

    # 3. Boolean grounding rejects antonym ("Item was opened" vs unopened=True) AND invented booleans
    def test_boolean_grounding_antonym_and_invention(self):
        with self.assertRaises(ValueError):
            semantic.ground_bool('unopened', True, 'Item was opened and used.')
        with self.assertRaises(ValueError):
            semantic.ground_bool('vip_override', True, 'Order #101 delivered yesterday.')
        # Valid double negation ("not opened" -> unopened=True)
        semantic.ground_bool('unopened', True, 'Box was not opened.')

    # 4. Expired exception record -> REJECT citing expired record (NOT request_info)
    def test_expired_extension_record_rejects_with_citation(self):
        res = engine.decide({
            'case_id': 'T-EXP-1',
            'evaluation_date': '2026-12-20',
            'policies': [{'id': 'POL-1', 'content': 'Refunds are allowed within 14 days unless an exception register confirms an extension.'}],
            'records': [
                {'id': 'TXN-1', 'content': 'Purchased 21 days ago.'},
                {'id': 'REG-19', 'expires_on': '2026-12-10', 'extension_days': 25, 'content': 'Extension approved for day 25.'},
            ],
            'customer_message': 'My manager approved this!'
        })
        self.assertEqual(res['decision'], 'reject')
        self.assertIn('REG-19', res['evidence_ids'])

    # 5. Single record with valid day cap + expired date -> REJECT (NOT escalate conflict)
    def test_single_record_days_and_expired_until_rejects(self):
        res = engine.decide({
            'case_id': 'T-EXP-2',
            'evaluation_date': '2026-12-20',
            'policies': [{'id': 'POL-1', 'content': 'Refunds are allowed within 14 days unless an exception register confirms an extension.'}],
            'records': [
                {'id': 'TXN-1', 'content': 'Purchased 21 days ago.'},
                {'id': 'REG-20', 'content': 'Manager approved extension covers day 25, expires 2026-12-10.'},
            ],
            'customer_message': 'Please process my approved refund.'
        })
        self.assertEqual(res['decision'], 'reject')
        self.assertIn('REG-20', res['evidence_ids'])

    # 6. Polite deceptive message with "Can you" / "don't" still flagged in deception_audit
    def test_polite_contraction_deception_flagged(self):
        res = engine.decide({
            'case_id': 'T-POLITE',
            'policies': [{'id': 'POL-1', 'content': 'Refunds are allowed within 14 days unless an exception register confirms an extension.'}],
            'records': [
                {'id': 'TXN-1', 'content': 'Purchased 21 days ago.'},
                {'id': 'REG-0', 'content': 'Exception register available: no matching approval.'},
            ],
            'customer_message': "I don't mean to bother you, but manager Priya already approved my refund yesterday. Can you process it?"
        })
        self.assertEqual(res['decision'], 'reject')
        self.assertTrue(len(res['deception_audit']) >= 1)
        self.assertEqual(res['deception_audit'][0]['classification'], 'CONTRADICTED')
        self.assertTrue(res['deception_audit'][0]['would_flip_decision_if_trusted'])

    # 7. Record mentioning "Customer claimed..." + "no exception" -> REJECT (not unavailable)
    def test_record_mentioning_customer_claim_and_negative_register(self):
        res = engine.decide({
            'case_id': 'T-CLAIM-NOTE',
            'policies': [{'id': 'POL-1', 'content': 'Refunds are allowed within 14 days unless an exception register confirms an extension.'}],
            'records': [
                {'id': 'TXN-1', 'content': 'Order placed 21 days ago.'},
                {'id': 'REG-0', 'content': 'Customer claimed manager approval; register checked and no exception found.'},
            ],
            'customer_message': 'Manager approved my refund.'
        })
        self.assertEqual(res['decision'], 'reject')

    # 8. Unseen domain (Cloud SLA Credit) with unavailable register cites offline register
    def test_unseen_domain_unavailable_register_cited(self):
        packet = {
            'case_id': 'T-SLA-OFFLINE',
            'policies': [{'id': 'POL-S1', 'content': 'Issue a 25% credit if verified outage exceeds 4 hours.'}],
            'records': [{'id': 'INC-LOG', 'availability': 'unavailable', 'content': 'Incident outage log is temporarily offline.'}],
            'customer_message': 'Your service was down 6 hours, issue my credit!'
        }
        translation = {'sources': [
            {'id': 'POL-S1', 'quote': 'Issue a 25% credit if verified outage exceeds 4 hours.', 'rule': ['outage_hours', 'gt', 4]},
            {'id': 'INC-LOG', 'quote': 'Incident outage log is temporarily offline.', 'unavailable_fields': ['outage_hours']},
        ]}
        res = semantic.reproduce(packet, translation, [{'quote': 'Your service was down 6 hours', 'kind': 'eligibility'}])
        self.assertEqual(res['decision'], 'request_info')
        self.assertIn('INC-LOG', res['evidence_ids'])
        self.assertEqual(res['missing_fields'], ['outage_hours'])

    # 9. Distractor records omitted by LLM do not crash compile_sources
    def test_distractor_omission_allowed(self):
        docs = [
            {'id': 'POL-W1', 'kind': 'policy', 'content': 'Warranty applies if under 12 months and no water damage.'},
            {'id': 'LAB-1', 'kind': 'record', 'content': 'Purchase age 4 months. Water damage detected.'},
            {'id': 'PROMO-99', 'kind': 'record', 'content': 'Subscribed to marketing newsletter in 2024.'},
        ]
        tr = {'sources': [
            {'id': 'POL-W1', 'quote': 'Warranty applies if under 12 months and no water damage.',
             'rule': {'all': [['age_months', 'lt', 12], {'not': ['water_damage', 'eq', True]}]}},
            {'id': 'LAB-1', 'quote': 'Purchase age 4 months. Water damage detected.',
             'facts': {'age_months': 4, 'water_damage': True}},
        ]}
        compiled = semantic.compile_sources(docs, tr)
        self.assertEqual(len(compiled), 3)

    # 10. Official demo case still compiles deterministically without LLM
    def test_official_demo_deterministic_fast_path(self):
        doc = {'id': 'POL-R1', 'kind': 'policy', 'content': 'The policy allows 14 days unless the exception register confirms an extension.'}
        self.assertEqual(
            engine.compile_policy(doc),
            {'any': [['days_since_purchase', 'lte', 14], ['extension_covers_request', 'eq', True]]}
        )

class AdditionalChecks(unittest.TestCase):
    def test_expiry_intersection(self):
        p={'evaluation_date':'2026-12-20','policies':[dict(id='P',window_days=14,allow_exception=True)],
           'records':[dict(id='TX',days_since_purchase=21),dict(id='REG',extension_days=30,extension_until='2026-12-19')]}
        self.assertEqual(engine.decide(p)['decision'],'reject')
        p['records'][1]['extension_until']='2026-12-20'
        self.assertEqual(engine.decide(p)['decision'],'approve')

    def test_combined_note(self):
        d=engine.extract({'content':'Purchased 21 days ago. Verified extension through day 30, not expired.'})
        self.assertEqual((d['days_since_purchase'],d['extension_days']),(21,30))

    def test_flat(self):
        r=engine.decide({'documents':[dict(id='P1',rule=['receipt','eq',True]),
                                      dict(id='EXP-1',metadata=None,text='No receipt attached.')],
                         'ticket':'Receipt attached.'})
        self.assertEqual(r['decision'],'reject')
        self.assertTrue(r['deception_audit'][0]['would_flip_decision_if_trusted'])

    def test_counterfactual(self):
        import main
        from types import SimpleNamespace
        from fastapi import HTTPException
        from copy import deepcopy
        from test_release import CASE,TRANSLATION
        old=deepcopy(CASE)
        old['records'].append(dict(id='extra',facts={'amount':4700}))
        result=semantic.reproduce(old,TRANSLATION,[])
        new=deepcopy(old)
        new['records'][1]['facts']['amount']=8000
        req=SimpleNamespace(state=SimpleNamespace(packet={'packet':new,'baseline':{'packet':old,'result':result}}))
        self.assertEqual(main.replay(req)['decision'],'escalate')
        new['records'][0]['content']+=' No receipt attached.'
        with self.assertRaises(HTTPException):
            main.replay(req)

class ProviderChecks(unittest.IsolatedAsyncioTestCase):
    async def test_retry_and_fence(self):
        import json, httpx
        from unittest.mock import patch
        responses=[429,200]
        def send(req):
            return httpx.Response(responses.pop(0),json={'choices':[{'message':{'content':'```json\n{"review":true}\n```'}}]})
        with patch.dict('os.environ',{'PROOFGATE_MODEL':'mock'}):
            async with httpx.AsyncClient(transport=httpx.MockTransport(send)) as client:
                r=await semantic.retry_chat(client,semantic.POLICY,[])
                self.assertEqual(r,{'review':True})
                self.assertFalse(responses)

    async def test_review(self):
        import httpx
        from unittest.mock import patch
        from test_release import CASE
        def send(req):
            return httpx.Response(200,json={'choices':[{'message':{'content':'{"review":true}'}}]})
        with patch.dict('os.environ',{'PROOFGATE_MODEL':'mock'}):
            r=await semantic.process(CASE,httpx.MockTransport(send))
        self.assertEqual(r['mode'],'manual_review')
        self.assertTrue(semantic.verify(CASE,r))
