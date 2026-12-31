import copy
import json
import math
import os
from pathlib import Path
import shutil
import struct
import sys
import tempfile
import unittest
import wave
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
from common import write_json, read_json, sha, validate_poem, load_job
from setup import find_font


class NarratorTests(unittest.TestCase):
    def test_narrator_override(self):
        from voice import narrator_for_scene
        self.assertEqual(narrator_for_scene({'child_cast': ['女孩'], 'narrator_override': 'boy'}), 'boy')
        self.assertEqual(narrator_for_scene({'child_cast': ['男孩'], 'narrator_override': 'girl'}), 'girl')

    def test_narrator_follows_final_cast(self):
        from voice import narrator_for_scene
        for scene, expected in [
            ({'child_cast': ['女孩'], 'narrator': 'boy'}, 'girl'),
            ({'child_cast': '男孩和女孩'}, 'boy'),
            ({'child_cast': '小女孩＋爸爸'}, 'girl'),
            ({'child_cast': ['男孩', '妈妈']}, 'boy'),
            ({'child_cast': [], 'child_voices': ['girl']}, 'boy'),
            ({'child_voices': ['boy', 'girl']}, 'boy'),
            ({'child_cast': ['女孩', '女孩', '妈妈']}, 'boy'),
            ({'child_cast_suggestion': '女孩'}, 'boy'),
            ({}, 'boy'),
        ]:
            with self.subTest(scene=scene):
                self.assertEqual(narrator_for_scene(scene), expected)


class PipelineTests(unittest.TestCase):
    def setUp(self):
        from PIL import Image, ImageDraw
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.job = Path(self.temp.name)
        self.old_font = os.environ.get('POETRY_FONT')
        font = find_font()
        if not font:
            self.skipTest('需要中文字体')
        os.environ['POETRY_FONT'] = font
        self.addCleanup(self.restore_font)
        self.poem = read_json(ROOT/'examples/poem.json')
        self.poem['source'] = {'verified': True, 'citation': '工程测试数据，不作教学来源'}
        self.poem['meaning'] = '春色满园，红杏出墙。'
        write_json(self.job/'poem.json', self.poem)
        write_json(self.job/'poem-check.json', {
            'status': 'pass', 'poem_sha256': sha(self.job/'poem.json'),
            'target': {'version': '工程测试夹具，非教材证据'},
            'sources': [{'citation': '测试数据', 'locator': 'tests/test_pipeline.py', 'checked_on': '2026-11-16'}],
            'checks': {key: {'status': 'pass', 'evidence': '仅测试流程，不代表教材事实核对'} for key in ('identity', 'text', 'completeness', 'pinyin', 'meaning')},
            'differences': [], 'unresolved': []
        })
        self.scene = read_json(ROOT/'examples/scene.json')
        self.scene.update(width=320, height=480, fps=10)
        write_json(self.job/'scene.json', self.scene)
        (self.job/'assets').mkdir()
        Image.new('RGB', (320, 480), '#f6efdf').save(self.job/'assets/background.png')
        sprite = Image.new('RGBA', (100, 100))
        draw = ImageDraw.Draw(sprite)
        draw.line((85, 90, 30, 20), fill='#698458', width=5)
        draw.ellipse((25, 15, 45, 35), fill='#dc8f85')
        sprite.save(self.job/'assets/apricot.png')
        with wave.open(str(self.job/'narration.wav'), 'wb') as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(48000)
            samples = [int(1500*math.sin(i*math.tau*220/48000)) for i in range(72000)]
            wav.writeframes(struct.pack('<'+'h'*len(samples), *samples))
        self.timeline = {'duration': 1.5, 'poem_sha256': sha(self.job/'poem.json'), 'audio_sha256': sha(self.job/'narration.wav'), 'segments': [{'kind': 'line', 'line_index': i, 'text': line['text'], 'start': .1+i*.3, 'end': .3+i*.3} for i, line in enumerate(self.poem['lines'])]}
        write_json(self.job/'timeline.json', self.timeline)

    def restore_font(self):
        if self.old_font is None:
            os.environ.pop('POETRY_FONT', None)
        else:
            os.environ['POETRY_FONT'] = self.old_font

    def test_measured_reading_and_byline(self):
        from render import Painter
        from common import han
        from PIL import ImageChops
        self.poem.update(validation_mode='source', author_pinyin=['sòng', 'yè', 'shào', 'wēng'],
                         source={'type': 'user', 'citation': 'fixture', 'locator': 'test'})
        write_json(self.job/'poem.json', self.poem)
        segments = [{'kind': 'title', 'text': '游园不值', 'start': 0, 'end': .4},
                    {'kind': 'author', 'text': '宋，叶绍翁', 'start': .4, 'end': 1}]
        for i, line in enumerate(self.timeline['segments']):
            line.update(start=1+i*.12, end=1+(i+1)*.12)
            segments.append(line)
        for part in segments:
            part['char_starts'] = [part['start']+.01*i for i in range(len(han(part['text'])))]
        segments[1]['char_starts'] = [.4, .55, .7, .85]
        self.timeline.update(segments=segments, poem_sha256=sha(self.job/'poem.json'))
        write_json(self.job/'timeline.json', self.timeline)
        painter = Painter(self.job)
        self.assertEqual(painter.byline, '〔宋〕 叶绍翁')
        highlighted, jumps = painter.reading(.625)
        self.assertEqual(highlighted['title'], {1, 2, 3, 4})
        self.assertEqual(highlighted['author'], {1, 4})
        self.assertEqual(jumps['author'][0], 4)
        rest = painter.text_layer(highlighted=highlighted)
        peak = painter.text_layer(highlighted=highlighted, jumps=jumps)
        moved = ImageChops.difference(rest, peak).getbbox()
        self.assertIsNotNone(moved)
        self.assertLess(moved[2]-moved[0], 16)
        self.assertNotIn('author', painter.reading(1.25)[1])
        self.assertEqual(painter.frame(.625).size, (320, 480))
        for invalid in ([], [.4, .4, .5, .6], [.4, .5, .6, 1]):
            segments[1]['char_starts'] = invalid
            write_json(self.job/'timeline.json', self.timeline)
            with self.assertRaisesRegex(ValueError, '逐字起音'):
                Painter(self.job)

    def test_byline_spacing_guard(self):
        from render import Painter
        self.scene['layout']['author'][1] = .10
        write_json(self.job/'scene.json', self.scene)
        with self.assertRaisesRegex(ValueError, '署名净空'):
            Painter(self.job)

    def test_rejects_unverified_source_and_missing_pinyin(self):
        bad = copy.deepcopy(self.poem)
        bad['source']['verified'] = False
        with self.assertRaisesRegex(ValueError, '来源'):
            validate_poem(bad)
        bad = copy.deepcopy(self.poem)
        bad['lines'][0]['pinyin'].pop()
        with self.assertRaisesRegex(ValueError, '拼音数量'):
            validate_poem(bad)

    def test_static_poster_accepts_local_data_without_review_audio_or_pinyin(self):
        from render import poster
        from PIL import Image
        self.poem.update(validation_mode='source', show_pinyin=False)
        self.poem['source'] = {'type': 'local_library', 'citation': '测试库', 'locator': 'https://example.org/poem', 'verified': False}
        self.poem.pop('title_pinyin')
        for line in self.poem['lines']:
            line.pop('pinyin')
        self.scene['layers'] = []
        write_json(self.job/'poem.json', self.poem)
        write_json(self.job/'scene.json', self.scene)
        for name in ('poem-check.json', 'timeline.json', 'narration.wav'):
            (self.job/name).unlink()
        with patch('common.probe', side_effect=AssertionError('静态图不能读取音频')):
            manifest = poster(self.job)
        self.assertFalse(manifest['show_pinyin'])
        with Image.open(self.job/manifest['image']) as image:
            self.assertEqual(image.size, (320, 480))
        self.assertFalse((self.job/'outputs/current.json').exists())
        self.assertFalse((self.job/'poem-check.json').exists())

    def test_static_poster_with_pinyin_renders_without_textbook_review(self):
        from render import poster
        self.poem.update(validation_mode='source', show_pinyin=True)
        self.poem['source'] = {'type': 'local_library', 'citation': '测试库', 'locator': 'https://example.org/poem', 'verified': False}
        self.scene['layers'] = []
        write_json(self.job/'poem.json', self.poem)
        write_json(self.job/'scene.json', self.scene)
        (self.job/'poem-check.json').unlink()
        manifest = poster(self.job)
        self.assertTrue(manifest['show_pinyin'])
        self.assertNotIn('narration.wav', manifest['inputs'])
        self.assertNotIn('poem-check.json', manifest['inputs'])

    def test_ruby_punctuation_uses_chinese_baseline(self):
        from render import Painter
        from PIL import Image, ImageDraw
        painter = Painter(self.job)
        painter.w = 1080
        for show_pinyin in (True, False):
            with self.subTest(show_pinyin=show_pinyin):
                painter.show_pinyin = show_pinyin
                bounds = {}
                for char in '鹅，。《》':
                    image = Image.new('RGBA', (300, 150))
                    painter.ruby(ImageDraw.Draw(image), char, ['é'] if char == '鹅' else [],
                                 [0, 0, 300, 150], '#493b34')
                    # Ignore the separate pinyin row when measuring visible glyphs.
                    bounds[char] = image.getchannel('A').crop((0, 60 if show_pinyin else 0, 300, 150)).getbbox()
                top, bottom = bounds['鹅'][1], bounds['鹅'][3]
                height = bottom - top
                for char in '，。':
                    self.assertGreater(bounds[char][1], top + height * .5)
                    self.assertLessEqual(bounds[char][3], bottom + height * .2)
                for char in '《》':
                    self.assertLess(abs((bounds[char][1] + bounds[char][3] - top - bottom) / 2), height * .2)

    def test_rejects_stale_audio_and_reordered_lines(self):
        bad = copy.deepcopy(self.timeline)
        bad['audio_sha256'] = 'old'
        write_json(self.job/'timeline.json', bad)
        with self.assertRaisesRegex(ValueError, '音频已改变'):
            load_job(self.job)
        bad = copy.deepcopy(self.timeline)
        bad['segments'][0]['line_index'] = 1
        write_json(self.job/'timeline.json', bad)
        with self.assertRaisesRegex(ValueError, '原文不一致'):
            load_job(self.job)

    def test_text_is_stationary_while_layer_moves(self):
        from render import Painter
        from PIL import ImageChops
        painter = Painter(self.job)
        first, later = painter.frame(1.3), painter.frame(2.3)
        self.assertIsNone(ImageChops.difference(first.crop((0, 0, 320, 250)), later.crop((0, 0, 320, 250))).getbbox())
        self.assertIsNotNone(ImageChops.difference(first, later).getbbox())

    def test_exposure_budget_uses_duration_and_hold_limit(self):
        from sequence import plan_exposures

        plan = plan_exposures(24, 28.2)
        self.assertEqual(plan['output_frames'], 677)
        self.assertEqual(plan['minimum_exposures'], 19)
        short = plan_exposures(24, 10)
        self.assertEqual(short['main_sequence_pose_budget'], 16)
        self.assertEqual(len(set(short['suggested_start_frames'])), 16)
        self.assertEqual(plan_exposures(24, .1)['suggested_start_frames'], [0, 1, 2])
        starts = plan['suggested_start_frames']
        self.assertEqual(starts[0], 0)
        self.assertLessEqual(max(b-a for a,b in zip(starts, starts[1:]+[677])), 36)
        self.assertEqual(plan_exposures(24, 28.2, 1)['minimum_exposures'], 29)

    def test_exposure_sequence_renders_first_middle_and_last_frames(self):
        from PIL import Image
        from sequence import render_sequence

        Image.new('RGBA', (10, 10), '#e85522').save(self.job/'assets/pair-talk.png')
        Image.new('RGBA', (10, 10), '#2288cc').save(self.job/'assets/pair-reply.png')
        sheet = self.job/'exposure.json'
        write_json(sheet, {'tracks': {'亲子': [
            {'frame': 0, 'file': 'assets/pair-talk.png', 'at': [17, 21]},
            {'frame': 8, 'file': 'assets/pair-reply.png', 'at': [17, 21]},
        ]}})
        frames = self.job/'frames'
        self.assertEqual(render_sequence(self.job, sheet, frames), 15)
        for index, expected in [(0, (232, 85, 34)), (7, (232, 85, 34)),
                                (8, (34, 136, 204)), (14, (34, 136, 204))]:
            with Image.open(frames/f'frame-{index:06d}.png') as image:
                self.assertEqual(image.getpixel((17, 21)), expected)

    def test_exposure_limit_counts_duplicate_reference_and_tail(self):
        from sequence import validate_tracks

        events = [{'frame': 0, 'file': 'initial'}, {'frame': 8, 'file': 'copied'},
                  {'frame': 16, 'file': 'next'}]
        with self.assertRaisesRegex(ValueError, '0.00–1.60s'):
            validate_tracks({'亲子': events}, 10, 2, 1.5,
                            lambda name: 'initial' if name == 'copied' else name)
        with self.assertRaisesRegex(ValueError, '1.60–3.20s'):
            validate_tracks({'亲子': events}, 10, 3.2, 1.5)
        validate_tracks({'亲子': [{'frame': 0, 'file': 'initial'}]}, 10, 1.5, 1.5)

    def test_frame_sequence_switches_on_cue_and_tracks_art_changes(self):
        from PIL import Image
        from render import Painter, render
        from poetry import verify
        file = 'assets/second.png'
        self.scene.update(layers=[], frame_sequence=[{'frame': 3, 'file': file}])
        write_json(self.job/'scene.json', self.scene)
        Image.new('RGB', (320, 480), 'blue').save(self.job/file)
        painter = Painter(self.job)
        self.assertNotEqual(painter.frame(.2).getpixel((0, 0)), (0, 0, 255))
        self.assertEqual(painter.frame(.3).getpixel((0, 0)), (0, 0, 255))
        self.assertEqual(painter.frame(1.4).getpixel((0, 0)), (0, 0, 255))
        render(self.job)
        self.assertEqual(verify(self.job)['engineering'], 'pass')
        Image.new('RGB', (320, 480), 'red').save(self.job/file)
        with self.assertRaisesRegex(ValueError, '输入或引擎'):
            verify(self.job)

    def test_rejects_motion_into_text(self):
        from render import Painter
        self.scene['layers'][0]['position'] = [.4, .25]
        write_json(self.job/'scene.json', self.scene)
        with self.assertRaisesRegex(ValueError, '文字区'):
            Painter(self.job)

    def test_rejects_opaque_layer(self):
        from PIL import Image
        from render import Painter
        Image.new('RGB', (100, 100), 'white').save(self.job/'assets/apricot.png')
        with self.assertRaisesRegex(ValueError, '透明'):
            Painter(self.job)

    @unittest.skipUnless(shutil.which('ffmpeg') and shutil.which('ffprobe'), '需要 FFmpeg')
    def test_render_decode_cache_and_review_guard(self):
        from render import render
        from poetry import verify, finalize
        manifest = render(self.job)
        self.assertEqual(verify(self.job)['engineering'], 'pass')
        self.assertEqual(manifest['video'], render(self.job)['video'])
        write_json(self.job/'review.json', {'sha256': {'video': manifest['video_sha256'], 'poem': sha(self.job/'poem.json'), 'scene': sha(self.job/'scene.json'), 'audio': sha(self.job/'narration.wav')}, 'visual': {'status': 'pass', 'evidence': '测试记录'}, 'listening': {'status': 'not_done'}, 'continuous_playback': {'status': 'not_done'}})
        with self.assertRaisesRegex(ValueError, 'listening'):
            finalize(self.job)
        self.scene['layers'][0]['motion']['degrees'] = 3
        write_json(self.job/'scene.json', self.scene)
        with self.assertRaisesRegex(ValueError, '输入或引擎'):
            verify(self.job)

    def test_event_is_once_and_returns_to_rest(self):
        from render import Painter
        from PIL import ImageChops
        self.scene['layers'][0]['motion'] = {'type': 'event', 'line': 0, 'offset': .1, 'duration': .3, 'cycles': 1, 'dx': .01, 'dy': 0}
        write_json(self.job/'scene.json', self.scene)
        painter = Painter(self.job)
        first, last = painter.frame(1.3), painter.frame(2.3)
        self.assertIsNone(ImageChops.difference(first, last).getbbox())


if __name__ == '__main__':
    unittest.main()
