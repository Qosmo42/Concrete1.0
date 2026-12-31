import tempfile
import unittest
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
from common import sha, write_json
from poetry import check_art


class ArtReviewTests(unittest.TestCase):
    def test_record_tracks_actual_art_and_support(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            art = root/'master.png'
            art.write_bytes(b'work A')
            write_json(root/'poem.json', {'title': '小池'})
            review = {'status': 'pass', 'image': art.name, 'image_sha256': sha(art),
                      'poem_sha256': sha(root/'poem.json'),
                      'checks': {'style': '暖纸细线', 'setting': '初夏卷荷', 'interaction': '沿手势看荷尖'}}
            write_json(root/'art-review.json', review)
            with self.assertRaisesRegex(ValueError, '支撑'):
                check_art(root)
            review['checks']['support'] = '鞋底接触土岸，水面位于石岸另一侧'
            write_json(root/'art-review.json', review)
            self.assertEqual(check_art(root), review)
            art.write_bytes(b'work B')
            with self.assertRaisesRegex(ValueError, '重新看图'):
                check_art(root)
