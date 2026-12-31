import copy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(ROOT / 'tests'))
from common import han, sha, write_json
import test_pipeline
from lettering import plan, styles


class LetteringTests(unittest.TestCase):
    def setUp(self):
        test_pipeline.PipelineTests.setUp(self)
        from PIL import Image, ImageDraw
        chars = set(han(self.poem['title'] + ''.join(line['text'] for line in self.poem['lines'])))
        glyphs, entries = {}, {}
        (self.job / 'glyphs').mkdir()
        for i, char in enumerate(sorted(chars)):
            file = f'glyphs/{i}.png'
            image = Image.new('RGBA', (48, 48))
            ImageDraw.Draw(image).line((8, 8, 35, 35), fill='#453323', width=5)
            image.save(self.job / file)
            glyphs[char] = file
            entries[char] = {'status': 'pass', 'sha256': sha(self.job / file), 'evidence': '结构测试用图，非字形验收'}
        self.scene['lettering'] = {'style': 'F46', 'glyphs': glyphs, 'review': 'glyphs/review.json'}
        write_json(self.job / 'glyphs/review.json', {'status': 'pass', 'style': 'F46', 'poem_sha256': sha(self.job/'poem.json'), 'glyphs': entries})
        write_json(self.job / 'scene.json', self.scene)

    restore_font = test_pipeline.PipelineTests.restore_font

    def test_catalog_and_plan(self):
        self.assertEqual(set(styles()), {f'F{i}' for i in range(41, 51)})
        data = plan(self.job, 'F46')
        self.assertEqual(set(data['characters']), set(self.scene['lettering']['glyphs']))
        self.assertTrue(all(Path(p).is_file() for p in data['reference_images']))

    def test_glyphs_render_and_highlight_changes(self):
        from render import Painter
        from PIL import ImageChops
        painter = Painter(self.job)
        self.assertIsNotNone(ImageChops.difference(painter.text_layers[-1].convert('RGB'), painter.text_layers[0].convert('RGB')).getbbox())
        self.assertEqual(painter.frame(.2).size, (320, 480))

    def test_missing_wrong_or_changed_glyph_blocks_render(self):
        from render import Painter
        char = next(iter(self.scene['lettering']['glyphs']))
        path = self.job/self.scene['lettering']['glyphs'][char]
        path.write_bytes(path.read_bytes() + b'changed')
        with self.assertRaisesRegex(ValueError, '未核对或已更改'):
            Painter(self.job)
        del self.scene['lettering']['glyphs'][char]
        write_json(self.job/'scene.json', self.scene)
        with self.assertRaisesRegex(ValueError, '覆盖'):
            Painter(self.job)

    def test_unknown_style_fails(self):
        from render import Painter
        self.scene['lettering']['style'] = 'F40'
        write_json(self.job/'scene.json', self.scene)
        with self.assertRaisesRegex(ValueError, 'F41'):
            Painter(self.job)

if __name__ == '__main__':
    unittest.main()
