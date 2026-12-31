import copy
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
from common import read_json, validate_poem
from baidu_poem import extract_structured, fetch_detail

class AccuracyTests(unittest.TestCase):
    def setUp(self):
        self.poem = read_json(ROOT/'examples/poem.json')
        self.poem['source'] = {'verified': True, 'citation': '结构测试'}

    def test_pinyin_tone_and_umlaut_are_distinct(self):
        p = copy.deepcopy(self.poem)
        p['lines'][0]['pinyin'][0] = 'lǜ'
        validate_poem(p)
        for invalid in ('lû', 'lu4', 'lu', 'lǜ́'):
            with self.subTest(invalid=invalid):
                p['lines'][0]['pinyin'][0] = invalid
                with self.assertRaises(ValueError):
                    validate_poem(p)
        # A syntactically valid lù is not automatically correct for a given word.
        p['lines'][0]['pinyin'][0] = 'lù'
        validate_poem(p)

    def test_neutral_tone_requires_explicit_position(self):
        p = copy.deepcopy(self.poem)
        p['lines'][0]['pinyin'][0] = 'de'
        with self.assertRaises(ValueError):
            validate_poem(p)
        p['lines'][0]['neutral_tone_positions'] = [0]
        validate_poem(p)

    def test_baidu_candidate_requires_full_pinyin_and_exact_title(self):
        payload = {'ret_array': [{'display_name': ['咏鹅'], 'literature_author': [{'display_name': ['骆宾王']}], 'poemlines': [{'name':'鹅', 'pinyin':'é', 'punc':'，'}, {'name':'曲项', 'pinyin':'qū xiàng', 'punc':'。'}]}]}
        page = '<script type="application/json">' + json.dumps(payload, ensure_ascii=False) + '</script>'
        self.assertEqual(extract_structured(page, '咏鹅')['lines'][1]['pinyin'], ['qū','xiàng'])
        self.assertIsNone(extract_structured(page, '静夜思'))
        payload['ret_array'][0]['poemlines'][1]['pinyin'] = ''
        self.assertIsNone(extract_structured('<script>'+json.dumps(payload,ensure_ascii=False)+'</script>', '咏鹅'))

    def test_finalization_requires_explicit_visual_text_review(self):
        import tempfile
        from unittest.mock import patch
        from common import write_json, sha
        from poetry import finalize
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for name in ('poem.json', 'scene.json', 'narration.wav'):
                (root/name).write_text('test')
            write_json(root/'poem.json', {'show_pinyin': True})
            (root/'outputs').mkdir()
            write_json(root/'outputs/current.json', {'video':'x.mp4','cover':'x.png'})
            hashes = {'video':'abc', 'poem':sha(root/'poem.json'), 'scene':sha(root/'scene.json'), 'audio':sha(root/'narration.wav')}
            review = {'sha256':hashes, **{key:{'status':'pass','evidence':'工程夹具'} for key in ('visual','listening','continuous_playback')}}
            write_json(root/'review.json', review)
            with patch('poetry.verify', return_value={'video_sha256':'abc'}):
                with self.assertRaisesRegex(ValueError, 'text 尚未验收'):
                    finalize(root)
                review['text'] = {'status':'pass','evidence':'测试','checks':{'title_author':'pass','poem_characters_punctuation':'pass','pinyin_tones_alignment':'fail','meaning':'pass'}}
                write_json(root/'review.json', review)
                with self.assertRaisesRegex(ValueError, 'pinyin_tones_alignment'):
                    finalize(root)

    def test_detail_page_extracts_poem_but_never_invents_missing_pinyin(self):
        entry = {'display_name':['咏鹅'], 'literature_author':[{'display_name':['骆宾王']}], 'poemlines':[{'name':'鹅','pinyin':'','punc':'，'}, {'name':'绿','pinyin':'','punc':'。'}]}
        html = '<textarea id="j_poem-body-content-value">' + json.dumps({'ret_array':[entry]},ensure_ascii=False) + '</textarea>'
        url = 'https://hanyu.baidu.com/shici/detail?pid=' + 'a'*32
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def geturl(self): return url
            def read(self, limit): return html.encode()
        with patch('baidu_poem.urlopen', return_value=Response()):
            result = fetch_detail('咏鹅', url)
        self.assertEqual(result['status'], 'partial')
        self.assertEqual(result['text'], '鹅，绿。')
        self.assertIsNone(result['pinyin'])
        self.assertEqual(result['verification'], 'unverified')

    def test_detail_textarea_with_pinyin_returns_unverified_candidate(self):
        entry = {'display_name':['咏鹅'], 'literature_author':[{'display_name':['骆宾王']}], 'poemlines':[{'name':'绿水','pinyin':'lǜ shuǐ','punc':'。'}]}
        html = '<textarea id="j_poem-body-content-value">' + json.dumps({'ret_array':[entry]},ensure_ascii=False) + '</textarea>'
        url = 'https://hanyu.baidu.com/shici/detail?pid=' + 'b'*32
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def geturl(self): return url
            def read(self, limit): return html.encode()
        with patch('baidu_poem.urlopen', return_value=Response()):
            result = fetch_detail('咏鹅', url)
        self.assertEqual(result['status'], 'candidate')
        self.assertEqual(result['poem']['lines'][0]['pinyin'], ['lǜ', 'shuǐ'])
        self.assertEqual(result['verification'], 'unverified')

    def test_detail_url_rejects_non_baidu_hosts(self):
        with self.assertRaises(ValueError):
            fetch_detail('咏鹅', 'https://example.com/shici/detail?pid=' + 'a'*32)

    def test_ambiguous_baidu_candidates_are_not_selected(self):
        entry = {'display_name':['咏鹅'],'literature_author':[{'display_name':['骆宾王']}],'poemlines':[{'name':'鹅','pinyin':'é','punc':'。'}]}
        self.assertIsNone(extract_structured('<script>'+json.dumps({'ret_array':[entry,entry]},ensure_ascii=False)+'</script>','咏鹅'))

if __name__ == '__main__':
    unittest.main()
