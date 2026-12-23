"""In-process requests with a disposable database and no provider calls."""
import asyncio
import json
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient

import server


class WorkspaceTests(TestCase):
    def setUp(self):
        root = self.enterContext(TemporaryDirectory(dir=Path(__file__).parent))
        self.enterContext(patch.object(server, 'DB', Path(root) / 'state.db'))
        self.enterContext(patch.object(server, 'progress', {'state': 'idle'}))
        self.enterContext(patch.object(server, 'active', None))
        self.enterContext(patch.object(server, 'key_override', ''))
        self.enterContext(patch.object(server, 'custom_override', None))
        self.enterContext(patch.object(server, 'route_override', None))
        self.enterContext(patch.dict(server.os.environ, DEEPSEEK_API_KEY='', WHEEL_PRO_BASE=''))
        self.client = self.enterContext(TestClient(server.app, base_url='http://127.0.0.1',
                                                   headers={'X-Wheel': 'local'}))

    def test_sample_and_import_are_usable_without_a_key(self):
        self.assertIn('造轮子', self.client.get('/').text)
        cfg = self.client.get('/api/config').json()
        self.assertFalse(cfg['ready'])
        self.assertTrue(cfg['examples'])
        for p in cfg['examples']:
            for finding in p['findings']:
                self.assertIn(finding['project_quote'], p['body'])
        result = self.client.post('/api/import', files=[('files', ('README.md', 'project notes')),
                                                       ('files', ('.env', 'not-for-import'))])
        self.assertEqual(result.json()['included'], 1)
        self.assertNotIn('not-for-import', result.text)
        self.assertEqual(self.client.post('/api/start', json={'body': 'project notes'}).status_code, 400)
        self.assertEqual(self.client.get('/api/projects').json(), [])
        self.assertEqual(self.client.get('/api/discoveries').json(), {'total': 0, 'items': []})

    def test_temporary_key_is_not_returned_or_persisted(self):
        self.assertEqual(self.client.post('/api/key', json={'key': 'mock-memory-only'}).status_code, 200)
        self.assertNotIn('mock-memory-only', self.client.get('/api/config').text)
        self.assertNotIn(b'mock-memory-only', server.DB.read_bytes())
        self.assertFalse(self.client.post('/api/key', json={'key': ''}).json()['ready'])

    def test_custom_settings_never_reuse_keys_for_another_endpoint(self):
        stages = {stage: dict(model='model-' + stage, custom=(stage == 'review'))
                  for stage in ('plan', 'query', 'screen', 'review')}
        settings = dict(stages=stages, key='temporary-search', base='https://models.example.org/v1/',
                        custom_key='temporary-review')
        saved = self.client.post('/api/settings', json=settings)
        self.assertTrue(saved.json()['ready'])
        self.assertEqual(saved.json()['routes']['review']['base'], 'https://models.example.org/v1')
        self.assertEqual(saved.json()['routes']['screen']['base'], server.API)
        for key in ('temporary-search', 'temporary-review'):
            self.assertNotIn(key, saved.text)
            self.assertNotIn(key, self.client.get('/api/config').text)
            self.assertNotIn(key.encode(), server.DB.read_bytes())
        settings.update(key='', custom_key='')
        self.assertTrue(self.client.post('/api/settings', json=settings).json()['ready'])
        settings.update(base='https://new.example.org/v1')
        self.assertEqual(self.client.post('/api/settings', json=settings).status_code, 400)
        self.assertEqual(self.client.get('/api/config').json()['routes'], saved.json()['routes'])
        self.assertFalse(self.client.delete('/api/settings').json()['ready'])

    def test_custom_range_survives_daily_recheck(self):
        runs = []

        async def simulated(engine, data):
            runs.append((data['width'], data['depth']))
            return dict(stamp=server.now(), findings=[], candidates=[])

        self.client.post('/api/key', json={'key': 'offline'})
        data = dict(body='Find broken links in Markdown', width=45, depth=39)
        with patch.object(server.Research, 'run', simulated):
            start = self.client.post('/api/start', json=data).json()
            self.client.portal.call(self.wait_for_check)
            pid = start['project']
            self.assertEqual(server.project(pid)['depth'], 39)
            self.client.post(f'/api/projects/{pid}/watch', json={'enabled': True})
            self.client.portal.call(server.check_due)
            self.assertEqual(len(runs), 1)
            with closing(server.connect()) as db, db:
                db.execute("UPDATE projects SET last_attempt='2020-01-01T00:00:00'")
            self.client.portal.call(server.check_due)
            self.client.portal.call(self.wait_for_check)
            self.assertEqual(runs, [(45, 39), (45, 39)])

    async def wait_for_check(self):
        await server.active
        self.assertEqual(server.progress['state'], 'done')

    def test_run_cancel_and_delete(self):
        async def hold(engine, data):
            await asyncio.Event().wait()

        self.client.post('/api/key', json={'key': 'offline'})
        with patch.object(server.Research, 'run', hold):
            data = {'name': 'sample', 'body': 'A workflow that tracks technical progress'}
            start = self.client.post('/api/start', json=data).json()
            self.assertEqual(start['state'], 'running')
            self.assertEqual(self.client.post('/api/start', json=data).status_code, 409)
            url = '/api/projects/' + start['project']
            self.assertEqual(self.client.delete(url).status_code, 409)
            self.assertEqual(self.client.post('/api/stop').json()['state'], 'failed')
            self.assertEqual(self.client.delete(url).status_code, 200)
            self.assertEqual(self.client.get('/api/progress').json(), {'state': 'idle'})

    def test_unread_by_version_and_partial_run_checkpoint(self):
        with closing(server.connect()) as db, db:
            db.execute("INSERT INTO projects(id,name) VALUES ('demo','sample')")
        def save(day, urls, partial=False):
            findings = [dict(url=url, quote='Original source text') for url in urls]
            report = dict(stamp=f'2026-12-{day}T01:02:03', findings=findings, partial=partial)
            return server.save_report('demo', report, automatic=True)

        first_urls = ['https://example.org/a', 'https://example.org/b']
        second_urls = ['https://example.org/c']
        first = save(12, first_urls)
        second = save(13, second_urls)
        save(14, second_urls, partial=True)
        self.assertEqual(server.project('demo')['last_success'][:10], '2026-12-13')
        self.assertEqual(self.client.get('/api/projects').json()[0]['unread'], len(first_urls + second_urls))
        self.assertEqual(self.client.get('/api/projects/demo').json()['current'], second)
        self.client.post(f'/api/projects/demo/seen?report={second}')
        self.assertEqual(self.client.get('/api/projects/demo').json()['current'], first)
        self.assertEqual(self.client.get('/api/projects').json()[0]['unread'], len(first_urls))
        self.client.delete('/api/projects/demo')
        with closing(server.connect()) as db:
            self.assertEqual(db.execute('SELECT count(*) FROM reports').fetchone()[0], 0)
            self.assertEqual(db.execute('SELECT count(*) FROM seen').fetchone()[0], 0)

    def test_discoveries_prefer_verified_reports_and_refresh_metadata(self):
        with closing(server.connect()) as db, db:
            db.executemany('INSERT INTO projects(id,name) VALUES (?,?)', [('a', 'First'), ('b', 'Second')])
        old = dict(url='https://example.org/transcript#top', title='Original')
        hit = dict(old, quote='Original source text')
        updated = dict(url='https://example.org/transcript?utm_source=web', title='Transcript 2',
                       date='2026-12-02', snippet='支持音频转写', channel='工具')
        other = dict(url='https://example.org/library', title='Another page')
        server.save_report('a', dict(stamp='2026-12-01', findings=[hit], candidates=[old]), False)
        verified = server.save_report('a', dict(stamp='2026-12-02', findings=[hit]), True)
        latest = server.save_report('b', dict(stamp='2026-12-03', findings=[], candidates=[updated, other]), True)
        page = self.client.get('/api/discoveries?verified=true').json()
        self.assertEqual(page['total'], 1)
        self.assertEqual(page['items'], [dict(updated, first_seen='2026-12-01', last_seen='2026-12-03',
                                               project='a', name='First', report=verified, verified=True, hits=3)])
        for query in ('TRANSCRIPT 2', 'example.org/transcript', '音频转写'):
            self.assertEqual(self.client.get('/api/discoveries', params={'q': query}).json(), page)
        self.assertEqual(self.client.get('/api/discoveries?limit=1&offset=2').json(), {'total': 2, 'items': []})
        self.assertEqual(self.client.get('/api/discoveries?offset=-1').status_code, 422)
        self.assertEqual(self.client.get('/api/discoveries?limit=101').status_code, 422)

        self.client.delete('/api/projects/a')
        self.assertEqual(self.client.get('/api/discoveries?verified=true').json()['total'], 0)
        remaining = self.client.get('/api/discoveries?q=transcript').json()['items'][0]
        self.assertEqual((remaining['report'], remaining['hits'], remaining['project']), (latest, 1, 'b'))
        self.client.delete('/api/projects/b')
        self.assertEqual(self.client.get('/api/discoveries').json()['total'], 0)

    def test_discovery_migration_skips_private_and_demo_sources(self):
        public = dict(url='https://example.org/public', title='Web result')
        private = dict(url='https://example.org/private', title='Local reading history')
        legacy = dict(candidates=[public, public, dict(url='file:///private')], local={'hits': [private]})
        sample = dict(demo=True, findings=[dict(url='https://example.org/sample', quote='Sample text')])
        with closing(server.connect()) as db, db:
            db.execute("INSERT INTO projects(id,name) VALUES ('p','Project')")
            db.executemany("INSERT INTO reports(project,stamp,payload) VALUES ('p','2026-11-02',?)",
                           [(json.dumps(legacy),), (json.dumps(sample),)])
            db.execute('PRAGMA user_version=0')
        server.init_db()
        server.init_db()
        page = self.client.get('/api/discoveries').json()
        self.assertEqual(page['total'], 1)
        self.assertEqual(page['items'][0]['url'], public['url'])
        self.assertEqual(page['items'][0]['hits'], 1)
        self.assertIs(page['items'][0]['verified'], False)

    def test_discovery_failure_rolls_back_the_report(self):
        with closing(server.connect()) as db, db:
            db.execute("INSERT INTO projects(id,name) VALUES ('p','Project')")
        report = dict(stamp='2026-12-03', findings=[dict(url='https://example.org/a', quote='Published text')])
        with patch.object(server, 'index_discoveries', side_effect=RuntimeError), self.assertRaises(RuntimeError):
            server.save_report('p', report, False)
        self.assertEqual(self.client.get('/api/projects').json()[0]['total'], 0)
        self.assertEqual(server.project('p')['last_success'], '')
        server.save_report('p', report, False)
        self.assertEqual(report['new_count'], 1)
        self.assertEqual(self.client.get('/api/discoveries').json()['items'][0]['hits'], 1)
