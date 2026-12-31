import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from poem_library import annotate_results, build_library, correct_record, prepare_from_library, prepare_record, search_library

ROOT = Path(__file__).resolve().parents[1]


class PoemLibraryTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.db = self.root / 'library.sqlite3'
        sources = {
            'poems.json': [
                {'title': '卜算子·咏梅', 'author': '陆游', 'content': ['驿外断桥边，'], 'grade': 8, 'term': {'$cond': 'bad'}},
                {'title': '咏梅', 'author': '测试作者', 'content': ['测试正文。'], 'grade': 0, 'term': 0},
            ],
            'poems_highschool.json': [
                {'title': '卜算子·咏梅', 'author': '陆游', 'content': ['驿外断桥边。', '', '寂寞开无主。'], 'collection_label': '测试册次'},
            ],
        }
        files = []
        for name, records in sources.items():
            data = json.dumps(records, ensure_ascii=False).encode()
            (self.root / name).write_bytes(data)
            files.append({'name': name, 'sha256': hashlib.sha256(data).hexdigest(), 'url': f'https://example.org/{name}'})
        (self.root / 'manifest.json').write_text(json.dumps({'repository': 'test', 'commit': 'test', 'files': files}))
        self.report = build_library(self.root, self.db)

    def test_dynasty_label_is_normalized_without_changing_source_values(self):
        correct_record('poems.json:0', {'dynasty': '宋代'}, self.db)
        build_library(self.root, self.db)
        result = search_library('卜算子', self.db, full=True)['results'][0]
        self.assertEqual(result['dynasty'], '宋')
        self.assertEqual(result['original']['dynasty'], '宋代')
        prepare_record(result, self.root/'prepared', with_pinyin=False)
        poem = json.loads((self.root/'prepared/poem.json').read_text())
        self.assertEqual(poem['dynasty'], '宋')

    def test_partial_title_orders_exact_first_and_keeps_versions(self):
        result = search_library('《咏梅》', self.db)
        self.assertEqual(result['total'], 3)
        self.assertEqual(result['results'][0]['title'], '咏梅')
        self.assertEqual(self.report['distinct_title_author'], 2)

    def test_author_filter_and_title_punctuation(self):
        result = search_library('卜算子 咏梅', self.db, author='陆游')
        self.assertEqual(result['total'], 2)
        self.assertNotEqual(result['results'][0]['content'], result['results'][1]['content'])

    def test_invalid_term_is_null_and_original_is_preserved(self):
        result = search_library('卜算子', self.db, full=True)['results'][0]
        self.assertIsNone(result['term'])
        self.assertEqual(result['original']['term'], {'$cond': 'bad'})
        self.assertIsNone(result['pinyin'])
        self.assertEqual(result['verification'], 'unverified')
        self.assertEqual(self.report['invalid_metadata'], 1)

    def test_stanza_breaks_are_preserved(self):
        results = search_library('卜算子', self.db)['results']
        self.assertEqual(results[1]['content'], ['驿外断桥边。', '', '寂寞开无主。'])

    def test_missing_custom_database_does_not_import_bundled_poems(self):
        db = self.root/'not-created.sqlite3'
        self.assertEqual(prepare_from_library('登鹳雀楼', self.root/'job', db)['status'], 'needs_web_search')
        with self.assertRaisesRegex(ValueError, '本地索引不存在'):
            search_library('登鹳雀楼', db)
        self.assertFalse(db.exists())

    def test_upstream_data_directory_uses_pinned_manifest(self):
        data = self.root/'src/data'
        data.mkdir(parents=True)
        for name in ('poems.json', 'poems_highschool.json'):
            shutil.copyfile(self.root/name, data/name)
        with patch('poem_library.BUNDLED_LIBRARY', self.root):
            self.assertEqual(build_library(data, self.db)['records'], 3)
            (data/'poems.json').write_text('[]')
            with self.assertRaisesRegex(ValueError, '哈希不符'):
                build_library(data, self.db)

    def test_failed_rebuild_preserves_working_database(self):
        before = self.db.read_bytes()
        (self.root / 'poems.json').write_text('[]')
        with self.assertRaisesRegex(ValueError, '哈希不符'):
            build_library(self.root, self.db)
        self.assertEqual(self.db.read_bytes(), before)

    def test_no_match_limit_and_read_only_queries(self):
        before = self.db.read_bytes()
        self.assertEqual(search_library('不存在的诗', self.db)['total'], 0)
        result = search_library('咏梅', self.db, limit=1)
        self.assertEqual((result['total'], result['returned']), (3, 1))
        self.assertEqual(self.db.read_bytes(), before)
        with self.assertRaises(ValueError):
            search_library('《》', self.db)

    def test_missing_node_has_actionable_error_without_modifying_records(self):
        result = search_library('卜算子', self.db)
        with patch('setup.shutil.which', return_value=None):
            with self.assertRaisesRegex(ValueError, '--no-pinyin'):
                annotate_results(result['results'])
        self.assertIsNone(result['results'][0]['pinyin'])

    def test_prepare_without_pinyin_never_calls_engine_or_requires_review(self):
        job = self.root / 'poster'
        with patch('poem_library.annotate_results', side_effect=AssertionError('不得注音')):
            result = prepare_from_library('咏梅', job, self.db, with_pinyin=False)
        self.assertEqual(result['status'], 'prepared')
        poem = json.loads((job / 'poem.json').read_text())
        self.assertFalse(poem['show_pinyin'])
        self.assertEqual(poem['validation_mode'], 'source')
        self.assertFalse(poem['source']['verified'])
        self.assertNotIn('title_pinyin', poem)
        self.assertNotIn('author_pinyin', poem)
        self.assertTrue(all('pinyin' not in line for line in poem['lines']))
        self.assertFalse((job / 'poem-check.json').exists())

    def test_missing_and_ambiguous_titles_do_not_annotate_or_write_jobs(self):
        job = self.root / 'missing'
        with patch('poem_library.annotate_results', side_effect=AssertionError('不得注音')):
            self.assertEqual(prepare_from_library('不存在', job, self.db)['status'], 'needs_web_search')
            self.assertEqual(prepare_from_library('卜算子', job, self.db)['status'], 'needs_selection')
        self.assertFalse(job.exists())

    def test_preparation_never_overwrites_existing_task(self):
        job = self.root / 'existing'
        job.mkdir()
        (job / 'poem.json').write_text('keep me')
        with self.assertRaisesRegex(ValueError, '非空'):
            prepare_from_library('咏梅', job, self.db, with_pinyin=False)
        self.assertEqual((job / 'poem.json').read_text(), 'keep me')

    def test_corrections_update_search_and_survive_rebuild(self):
        correct_record('poems.json:1', {'title': '本地改名', 'author': '本地作者', 'content': ['本地正文。']}, self.db)
        self.assertEqual(search_library('本地改名', self.db, author='本地作者')['total'], 1)
        build_library(self.root, self.db)
        result = search_library('本地改名', self.db)['results'][0]
        self.assertEqual(result['content'], ['本地正文。'])
        self.assertTrue(result['source']['local_modified'])

    def test_upstream_changes_cannot_overwrite_local_corrections(self):
        correct_record('poems.json:1', {'title': '本地改名'}, self.db)
        before = self.db.read_bytes()
        path = self.root / 'poems.json'
        upstream = json.loads(path.read_text())
        upstream[1]['content'] = ['上游改动。']
        data = json.dumps(upstream).encode()
        path.write_bytes(data)
        manifest = json.loads((self.root / 'manifest.json').read_text())
        manifest['files'][0]['sha256'] = hashlib.sha256(data).hexdigest()
        (self.root / 'manifest.json').write_text(json.dumps(manifest))
        with self.assertRaisesRegex(ValueError, '上游数据已变化'):
            build_library(self.root, self.db)
        self.assertEqual(self.db.read_bytes(), before)

    def test_web_record_uses_same_no_pinyin_preparation(self):
        record = {'title': '测试', 'author': '作者', 'dynasty': '唐', 'content': ['白毛浮绿水，'],
                  'translation': '工程夹具', 'source': {'citation': '测试来源', 'url': 'https://example.org/poem'}}
        with patch('poem_library.annotate_results', side_effect=AssertionError('不得注音')):
            prepare_record(record, self.root / 'web', with_pinyin=False, source_type='web')
        poem = json.loads((self.root / 'web/poem.json').read_text())
        self.assertEqual(poem['source']['type'], 'web')
        self.assertEqual(poem['lines'][0]['text'], record['content'][0])

    @unittest.skipUnless(shutil.which('node') and (ROOT / 'scripts/pinyin/node_modules/pinyin-pro/package.json').is_file(), '可选拼音依赖未安装')
    def test_local_pinyin_override_is_used_in_default_preparation(self):
        correct_record('poems.json:1', {'content': ['白毛浮绿水，'], 'pinyin_override': {'lines': [['bái', 'máo', 'fú', 'lù', 'shuǐ']]}}, self.db)
        job = self.root / 'annotated'
        result = prepare_from_library('咏梅', job, self.db)
        self.assertEqual(result['status'], 'prepared')
        poem = json.loads((job / 'poem.json').read_text())
        self.assertTrue(poem['show_pinyin'])
        self.assertEqual(poem['lines'][0]['pinyin'][3], 'lù')
        self.assertEqual(poem['pinyin_source']['corrections'][-1]['type'], 'local_library')

    @unittest.skipUnless(shutil.which('node') and (ROOT / 'scripts/pinyin/node_modules/pinyin-pro/package.json').is_file(), '可选拼音依赖未安装')
    def test_cli_generates_pinyin_without_changing_database_or_original(self):
        before = self.db.read_bytes()
        command = [sys.executable, str(ROOT / 'scripts/poem_library.py'), 'search', '卜算子', '--db', str(self.db)]
        completed = subprocess.run(command, capture_output=True, text=True, check=True)
        result = json.loads(completed.stdout)
        for entry in result['results']:
            self.assertEqual(entry['pinyin']['engine'], 'pinyin-pro')
            self.assertFalse(entry['pinyin']['verified'])
            self.assertEqual(entry['verification'], 'unverified')
            self.assertEqual([line['text'] for line in entry['pinyin']['lines']], entry['content'])
        self.assertEqual(self.db.read_bytes(), before)
        plain = subprocess.run([*command, '--no-pinyin'], capture_output=True, text=True, check=True)
        self.assertIsNone(json.loads(plain.stdout)['results'][0]['pinyin'])


if __name__ == '__main__':
    unittest.main()
