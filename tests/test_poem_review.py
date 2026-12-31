import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
from common import read_json, write_json, sha, validate_poem_review, load_job


class PoemReviewTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.job = Path(self.temp.name)
        self.poem = read_json(ROOT/'examples/poem.json')
        self.poem['source'] = {'verified': True, 'citation': '工程夹具，非教材证据'}
        write_json(self.job/'poem.json', self.poem)
        self.review = {
            'status': 'pass', 'poem_sha256': sha(self.job/'poem.json'),
            'target': {'version': '工程测试版本'},
            'sources': [{'citation': '工程夹具', 'locator': 'tests/test_poem_review.py', 'checked_on': '2026-11-16'}],
            'checks': {key: {'status': 'pass', 'evidence': '工程测试依据'} for key in ('identity', 'text', 'completeness', 'pinyin', 'meaning')},
            'differences': [], 'unresolved': []
        }

    def save(self):
        write_json(self.job/'poem-check.json', self.review)

    def test_missing_record_blocks_voice_before_model_access(self):
        result = subprocess.run([sys.executable, str(ROOT/'scripts/poetry.py'), 'voice', str(self.job)], text=True, capture_output=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('缺少教材古诗校验记录', result.stderr)

    def test_missing_record_blocks_render_before_assets(self):
        write_json(self.job/'scene.json', {})
        with self.assertRaisesRegex(ValueError, '缺少教材古诗校验记录'):
            load_job(self.job)

    def test_valid_record_is_accepted(self):
        self.save()
        self.assertEqual(validate_poem_review(self.job)['status'], 'pass')

    def test_poem_and_pinyin_changes_invalidate_record(self):
        self.save()
        for change in ('text', 'pinyin'):
            with self.subTest(change=change):
                poem = copy.deepcopy(self.poem)
                if change == 'text':
                    poem['lines'][0]['text'] = '应怜屐齿印青苔，'
                else:
                    poem['lines'][0]['pinyin'][0] = 'yìng'
                write_json(self.job/'poem.json', poem)
                with self.assertRaisesRegex(ValueError, '重新核验'):
                    validate_poem_review(self.job)

    def test_missing_evidence_and_unresolved_items_rejected(self):
        original = copy.deepcopy(self.review)
        changes = [
            ('status', 'needs_confirmation'), ('sources', []), ('target', {}),
            ('checks', {}), ('unresolved', ['教材节选范围未确定'])
        ]
        for key, value in changes:
            with self.subTest(key=key):
                self.review = {**original, key: value}
                self.save()
                with self.assertRaises(ValueError):
                    validate_poem_review(self.job)


if __name__ == '__main__':
    unittest.main()
