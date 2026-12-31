import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
from poetry import check_motion_script, sha


class MotionScriptTests(unittest.TestCase):
    def test_missing_object_and_stale_script(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            script = root/'motion-script.md'
            script.write_text('## 画面对象\n- 人｜停步倾听\n- 草｜根固定，草尖随风\n')
            motion = {'script_sha256': sha(script), 'object_review': {'人': '第3秒停步'}}
            with self.assertRaisesRegex(ValueError, '逐项'):
                check_motion_script(root, motion)
            motion['object_review']['草'] = '第3至5秒草尖弯曲后回弹'
            check_motion_script(root, motion)
            script.write_text(script.read_text()+'\n## 新节拍\n')
            with self.assertRaisesRegex(ValueError, '不匹配'):
                check_motion_script(root, motion)

    def test_shared_pose_still_requires_each_actor(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            script = root/'motion-script.md'
            script.write_text('## 画面对象\n- 男孩｜迈步回望\n- 妈妈｜牵手跟上\n')
            motion = {'script_sha256': sha(script), 'object_review': {'男孩': '第22秒在平台回头'}}
            with self.assertRaisesRegex(ValueError, '逐项'):
                check_motion_script(root, motion)
            motion['object_review']['妈妈'] = '第22秒后脚抬起，23秒并脚站稳'
            check_motion_script(root, motion)
