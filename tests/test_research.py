"""本地回放模型和搜索响应，测试时不连接网络。"""
import json
import unittest
from unittest.mock import patch

import httpx

import materials
import research


PROJECT = '批量检查文档里的失效链接，按文件名和行号整理报告。'
QUOTE = 'This tool checks Markdown links and reports broken references with line numbers.'
ARTICLE = 'Documentation maintenance. ' + QUOTE
SUMMARY = 'This sentence appears only in the search summary.'
URL = 'https://example.org/link-checker'
PLAN = {
    'goal': '比较文档检查工具',
    'tracks': [{'topic': '文档检查', 'anchor': '批量检查文档里的失效链接',
                'zh': '失效链接 检查', 'en': 'broken links'}],
    'terms': ['link checker'],
}
FINDING = {
    'id': 1, 'kind': '已有先例', 'headline': '已有文档链接检查器',
    'project_quote': '批量检查文档里的失效链接', 'quote': QUOTE,
    'overlap': '可以定位失效链接', 'gap': '尚未验证中文锚点', 'action': '用一份含中文锚点的文档试跑',
}


class EvidenceTests(unittest.TestCase):
    def test_import_filters_and_limits(self):
        for path in ['.env', 'app/credentials.json', 'node_modules/lib/main.js', 'dist/app.js']:
            self.assertEqual(materials.priority(path), 100)
        files = [('main.py', b'api_key = "dummy-value"\n' + b'x' * 40000),
                 ('README.md', '文档检查'.encode())]
        result = materials.pack(files, len(files))
        self.assertLessEqual(len(result['body']), materials.MAX_TEXT)
        self.assertEqual(result['clipped'], 1)
        self.assertIn('文档检查', result['body'])
        self.assertNotIn('dummy-value', result['body'])

    def test_paper_mirrors_keep_the_copy_with_body(self):
        rows = [{'url': 'https://huggingface.co/papers/2401.00001', 'title': 'Mirror'},
                {'url': 'https://arxiv.org/pdf/2401.00001v2.pdf', 'content': ARTICLE, 'title': 'Original'}]
        job = {'channel': '论文', 'query': 'broken links'}
        merged = research.merge_results([(job, rows)])
        self.assertEqual(len(merged), 1)
        self.assertEqual(merged[0]['content'], ARTICLE)
        self.assertEqual(merged[0]['url'], rows[1]['url'])
        self.assertEqual(merged[0]['title'], 'Original')

    def test_reject_private_paths_before_query_truncation(self):
        for term in ['contact reader@example.org', 'c:/private/doc', 'x' * 130 + ' sk-' + 'a' * 30]:
            self.assertEqual(research.public_phrase(term, 140), '')

    def test_channel_and_date_limits(self):
        generated = {'searches': [{'query': v} for v in ('链接检查', 'broken links', 'link checker', '失效网址')]}
        jobs = research.search_tasks(PLAN, generated, 4, '2026-11-25')
        self.assertEqual([j['channel'] for j in jobs], list(research.CHANNELS))
        self.assertIn('site:github.com', jobs[0]['query'])
        self.assertIn('site:arxiv.org', jobs[1]['query'])
        self.assertTrue(all('after:2026-11-25' in j['query'] for j in jobs[2:]))

    def test_plan_must_cite_project(self):
        with self.assertRaises(research.ResearchError):
            research.parse_plan(PLAN, '这个项目负责转换文档格式。')

    def test_only_verifiable_quotes_and_original_links_survive(self):
        source = dict(url=URL, title='Link Checker', date='', query='link', channel='工具',
                      content=ARTICLE, evidence=ARTICLE, snippet=SUMMARY)
        invalid = [dict(FINDING, id=99), dict(FINDING, id=True),
                   dict(FINDING, project_quote='已在生产环境验证报告生成'),
                   dict(FINDING, quote=SUMMARY)]
        spoof = dict(FINDING, url='https://example.org/wrong')
        data = {'findings': [*invalid, spoof, FINDING]}
        cards, rejected = research.verify(data, PROJECT, {1: source})
        self.assertEqual(rejected, len(invalid) + 1)
        self.assertEqual([c['url'] for c in cards], [URL])

    def test_tracking_ignores_link_noise_but_keeps_new_evidence(self):
        original = research.evidence_key(dict(url=URL, quote=QUOTE))
        repeated = dict(url=URL + '?utm_source=news#section', quote='  ' + QUOTE + '\n')
        self.assertEqual(research.evidence_key(repeated), original)
        self.assertNotEqual(research.evidence_key(dict(url=URL, quote=ARTICLE)), original)


class PipelineTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.dialogue = []
        self.results = [{'title': 'Link Checker', 'url': URL, 'summary': SUMMARY}]
        self.search_status = 200
        self.fetch_status = 200

    def respond(self, request):
        body = json.loads(request.content)
        path = request.url.path
        if path == '/v1/tools/search':
            self.assertTrue(body['need_content'])
            status = 429 if 'unavailable' in body['query'] else self.search_status
            return httpx.Response(status, json={'results': self.results})
        if path == '/v1/tools/fetch':
            self.assertEqual(body['url'], URL)
            return httpx.Response(self.fetch_status, json={'content': ARTICLE})
        self.assertEqual(path, '/chat/completions')
        user = json.loads(body['messages'][-1]['content'])
        self.dialogue.append((body['model'], user))
        if 'pages' in user:
            answer = {'findings': [FINDING]}
        elif 'results' in user:
            answer = {'picks': [{'id': 1}, {'id': 99}]}
        elif 'tracks' in user:
            queries = ['link checker', 'broken links', '文档检查', 'unavailable']
            answer = {'searches': [{'query': q} for q in queries]}
        else:
            answer = PLAN
        choice = {'message': {'content': json.dumps(answer)}}
        return httpx.Response(200, json={'choices': [choice]})

    async def investigate(self):
        models = {'base': research.API, 'pro': 'planner', 'fast': 'scout'}
        with patch.object(research, 'model_info', return_value=models):
            engine = research.Research('offline', lambda *a, **kw: None, httpx.MockTransport(self.respond))
            return await engine.run({'body': PROJECT, 'focus': '', 'width': 4})

    async def test_partial_search_still_reviews_fetched_text(self):
        report = await self.investigate()
        self.assertTrue(report['partial'])
        self.assertEqual(sum('error' in job for job in report['searches']), 1)
        self.assertEqual(report['calls']['search'], 4)
        self.assertEqual(report['calls']['fetch'], 1)
        self.assertEqual(len(report['candidates']), 1)
        self.assertEqual([model for model, _ in self.dialogue], ['planner', 'scout', 'scout', 'planner'])
        self.assertNotIn('anchor', self.dialogue[1][1]['tracks'][0])
        self.assertEqual(self.dialogue[-1][1]['pages'][0]['evidence'], ARTICLE)
        self.assertEqual([card['quote'] for card in report['findings']], [QUOTE])

    async def test_missing_body_stays_a_candidate(self):
        self.fetch_status = 404
        report = await self.investigate()
        self.assertEqual(report['read'], 0)
        self.assertEqual(report['findings'], [])
        self.assertIn('error', report['candidates'][0])
        self.assertEqual(report['calls']['pro'], 1)

    async def test_all_searches_failed_is_not_a_clean_result(self):
        self.search_status = 503
        with self.assertRaises(research.ResearchError):
            await self.investigate()


class RoutingAndBudgetTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.routes = {
            'plan': {'base': 'https://models.example.org/v1/', 'model': 'planner'},
            'query': {'base': research.API, 'model': 'writer'},
            'screen': {'base': 'https://models.example.org/v1', 'model': 'picker'},
            'review': {'base': research.API, 'model': 'reviewer'},
        }
        self.batches = []
        self.screen_sizes = []
        self.fail_reviews = set()
        self.query_cap = 0
        self.fail_first_screen = False

    def respond(self, request):
        payload = json.loads(request.content)
        custom = request.url.host == 'models.example.org'
        credential = 'separate' if custom else 'default'
        self.assertEqual(request.headers['authorization'], 'Bearer ' + credential)
        if request.url.path == '/v1/tools/search':
            self.assertFalse(custom)
            self.assertEqual(payload['count'], 8)
            group = payload['query'].split()[1]
            return httpx.Response(200, json={'results': [
                {'url': f'{URL}/{group}/{index}', 'content': ARTICLE} for index in range(8)
            ]})
        model = payload['model']
        self.assertEqual(custom, model in ('planner', 'picker'))
        self.assertEqual('thinking' in payload, not custom)
        self.assertEqual(request.url.path, '/v1/chat/completions' if custom else '/chat/completions')
        data = json.loads(payload['messages'][1]['content'])
        if model in ('writer', 'picker'):
            self.assertNotIn('project', data)
            self.assertNotIn('focus', data)
            self.assertNotIn('anchor', data['tracks'][0])
        else:
            self.assertEqual(data['project'], PROJECT)
        if model == 'planner':
            result = PLAN
        elif model == 'writer':
            self.query_cap = payload['max_tokens']
            result = {'searches': [{'query': f'links {i}'} for i in range(data['width'])]}
        elif model == 'picker':
            rows = data['results']
            self.screen_sizes.append(len(rows))
            if self.fail_first_screen and rows[0]['id'] == 1:
                return httpx.Response(503)
            picks = [{'id': row['id']} for row in rows[:data['limit']]]
            result = {'picks': [{'id': 9999}, picks[0], *picks]}
        else:
            self.assertEqual(model, 'reviewer')
            pages = data['pages']
            self.batches.append([p['id'] for p in pages])
            if len(self.batches) in self.fail_reviews:
                return httpx.Response(429)
            result = {'findings': [dict(FINDING, id=p['id']) for p in pages]}
        return httpx.Response(200, json={'choices': [{'message': {'content': json.dumps(result)}}]})

    async def run_case(self, width=4, depth=10, custom_key='separate'):
        engine = research.Research('default', lambda *a, **kw: None, httpx.MockTransport(self.respond),
                                   routes=self.routes, custom_key=custom_key)
        return await engine.run({'body': PROJECT, 'focus': '中文链接', 'width': width, 'depth': depth})

    async def test_custom_routes_and_default_limits(self):
        report = await self.run_case()
        self.assertEqual(report['models'], dict(plan='planner', query='writer', screen='picker',
                                                review='reviewer', pro='planner', fast='writer'))
        self.assertEqual(report['calls'], dict(pro=2, fast=3, search=4, fetch=0, input=0, output=0))
        self.assertEqual(self.batches, [[1, 25, 2, 26, 3, 27, 4, 28, 5, 29]])
        self.assertEqual(len(report['findings']), 6)
        self.assertFalse(report['partial'])

    async def test_custom_keys_are_separate_even_with_missing_or_empty_setting(self):
        with patch.dict(research.os.environ, WHEEL_PRO_KEY='separate'):
            await self.run_case(width=5, depth=1, custom_key=None)
            self.assertEqual(self.batches, [[1]])
            with self.assertRaisesRegex(research.ResearchError, '独立密钥'):
                await self.run_case(custom_key='')
        with patch.dict(research.os.environ, WHEEL_PRO_KEY=''):
            with self.assertRaisesRegex(research.ResearchError, '独立密钥'):
                await self.run_case(custom_key=None)

    async def test_high_budget_keeps_review_batches_separate(self):
        report = await self.run_case(width=64, depth=60)
        self.assertEqual(len(report['candidates']), 512)
        self.assertEqual(report['calls']['pro'], 7)
        self.assertEqual(report['calls']['fast'], 23)
        self.assertGreater(self.query_cap, 2300)
        self.assertCountEqual(self.screen_sizes, [24] * 21 + [8])
        self.assertEqual([len(group) for group in self.batches], [10] * 6)
        self.assertEqual(len({sid for group in self.batches for sid in group}), 60)
        self.assertEqual(len(report['findings']), 36)
        self.assertFalse(report['partial'])

    async def test_partial_review_retains_completed_batches(self):
        self.fail_reviews = {2}
        report = await self.run_case(width=4, depth=31)
        self.assertEqual(report['read'], 31)
        self.assertEqual(len(report['findings']), 13)
        self.assertTrue(report['partial'])
        self.assertIn('终审', report['warnings'][0])
        self.assertIn('429', report['warnings'][0])

    async def test_all_reviews_failed_preserves_cause(self):
        self.fail_reviews = {1, 2}
        with self.assertRaisesRegex(research.ResearchError, '终审全部失败.*429'):
            await self.run_case(depth=18)

    async def test_partial_screen_still_produces_report(self):
        self.fail_first_screen = True
        report = await self.run_case()
        self.assertTrue(report['partial'])
        self.assertEqual(report['read'], 6)
        self.assertIn('初筛', report['warnings'][0])

    async def test_invalid_budget_fails_before_search(self):
        for width, depth in [(3, 10), (65, 10), (4, 0), (4, 61), (4, True), (4.5, 10)]:
            with self.subTest(width=width, depth=depth), self.assertRaises(research.ResearchError):
                await self.run_case(width, depth)
        self.assertEqual(self.query_cap, 0)
