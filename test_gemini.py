import unittest
import json
from unittest.mock import patch
import os
import httpx
from semantic import process, GEMINI_URL, GEMINI_MODEL
from test_release import CASE, TRANSLATION
from main import health


class GeminiTests(unittest.IsolatedAsyncioTestCase):
    @patch.dict(os.environ,{'GEMINI_API_KEY':'fake-test-value','PROOFGATE_BASE_URL':'https://example.invalid'})
    async def test_server_config(self):
        requests=[]
        def send(req):
            requests.append(req)
            data=json.loads(req.content)
            output=TRANSLATION if 'sources' in data['messages'][0]['content'] else {'claims':[]}
            return httpx.Response(200,json={'choices':[{'message':{'content':json.dumps(output)}}]})
        result=await process(CASE,transport=httpx.MockTransport(send))
        self.assertEqual(len(requests),2)
        for req in requests:
            self.assertEqual(str(req.url),GEMINI_URL+'/chat/completions')
            self.assertEqual(req.headers['Authorization'],'Bearer fake-test-value')
            self.assertEqual(json.loads(req.content)['model'],GEMINI_MODEL)
        self.assertEqual(result['mode'],'model_assisted')
        self.assertNotIn('fake-test-value',json.dumps([health(),result]))
