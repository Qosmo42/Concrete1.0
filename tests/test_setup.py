import contextlib
import io
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import setup


class SetupTests(unittest.TestCase):
    def test_check_never_installs_or_writes(self):
        with patch.object(setup, 'find_python', return_value=None), patch.object(setup, 'find_model', return_value=None), patch.object(setup, 'find_font', return_value=None), patch.object(setup, 'system_install') as install, patch.object(setup, 'write_json') as write, contextlib.redirect_stdout(io.StringIO()):
            self.assertFalse(setup.setup(check=True))
            install.assert_not_called()
            write.assert_not_called()

    def test_existing_dependencies_do_not_run_install_commands(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(setup, 'HOME', Path(directory)), patch.object(setup, 'find_python', return_value='/existing/python'), patch.object(setup, 'find_model', return_value='/existing/model'), patch.object(setup, 'find_font', return_value='/existing/font'), patch.object(setup.shutil, 'which', return_value='/existing/tool'), patch.object(setup, 'python_ok', return_value=True), patch.object(setup, 'model_complete', return_value=True), patch.object(setup, 'run') as command, contextlib.redirect_stdout(io.StringIO()):
            self.assertTrue(setup.setup())
            command.assert_not_called()
            self.assertTrue((Path(directory)/'runtime.json').is_file())

    def test_missing_weight_shard_is_not_complete(self):
        import json
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root/'config.json').write_text('{}')
            (root/'tokenizer.json').write_text('{}')
            with (root/'part-1.safetensors').open('wb') as file:
                file.truncate(1000001)
            (root/'model.safetensors.index.json').write_text(json.dumps({'weight_map': {'a':'part-1.safetensors','b':'part-2.safetensors'}}))
            self.assertFalse(setup.model_complete(root))


if __name__ == '__main__':
    unittest.main()
