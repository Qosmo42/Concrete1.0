import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import music


class PassageTests(unittest.TestCase):
    def test_theme_precedes_rotation_and_retries_keep_choice(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            tracks = {name: {'id': name, 'neutral': True, 'tags': tags}
                      for name, tags in [('qin', ['白梅']), ('xiao', []), ('zheng', [])]}
            with patch.object(music, 'available_tracks', return_value=tracks), patch.dict(os.environ, XDG_DATA_HOME=directory):
                def job(name, title):
                    p = root / name
                    p.mkdir()
                    (p / 'poem.json').write_text(json.dumps({'title': title}))
                    return p
                a = job('a', '白梅')
                self.assertEqual(music.choose(a)['id'], 'qin')
                b, c = job('b', '清晨'), job('c', '登楼')
                first = music.choose(b)
                self.assertNotEqual(first, music.choose(c))
                self.assertEqual(first, music.choose(b))
                (a / 'scene.json').write_text('{"music":false}')
                self.assertIsNone(music.choose(a))
                self.assertEqual(music.choose(a, track_id='zheng')['id'], 'zheng')
