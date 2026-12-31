import contextlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
import setup


class InstallTests(unittest.TestCase):
    def test_public_export_excludes_private_files_and_handles_missing_library(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)/'public skill'
            cmd = ['bash', str(ROOT/'install.sh'), '--public', '--target', target.name]
            subprocess.run(cmd, cwd=directory, check=True, capture_output=True)
            self.assertNotEqual(subprocess.run(cmd, cwd=directory, capture_output=True).returncode, 0)
            library = target/'dependencies/gushi_k12'
            self.assertEqual([p.name for p in library.iterdir()], ['manifest.json'])
            for name in ('work', 'outputs', 'local', '.env', 'assets/style-reference'):
                self.assertFalse((target/name).exists())
            job = Path(directory)/'job'
            result = json.loads(subprocess.check_output(
                [sys.executable, '-B', target/'scripts/poem_library.py', 'prepare', '登鹳雀楼', job, '--no-pinyin']))
            self.assertEqual(result['reason'], 'local_library_unavailable')
            self.assertFalse(job.exists())
            (library/'poems.json').write_text('[]')
            (target/'.env').write_text('test')
            result = subprocess.run([sys.executable, target/'scripts/validate_package.py', '--public'],
                                    capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn('poems.json', result.stdout)
            self.assertIn('.env', result.stdout)

    @unittest.skipUnless((ROOT/'dependencies/gushi_k12/poems.json').is_file(), '本地离线快照未配置')
    def test_fresh_install_uses_bundled_poems_and_preserves_edits(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory)/'living-poem'
            subprocess.run(['bash', str(ROOT/'install.sh'), '--target', str(target)],
                           check=True, capture_output=True)

            def run(*args):
                return json.loads(subprocess.check_output(
                    [sys.executable, target/'scripts/poem_library.py', *args], cwd=directory))

            job = Path(directory)/'job'
            db = target/'work/poem-library/library.sqlite3'
            self.assertFalse(db.exists())
            self.assertEqual(run('prepare', '登鹳雀楼', job, '--author', '王之涣', '--no-pinyin')['status'], 'prepared')
            poem = json.loads((job/'poem.json').read_text())
            self.assertTrue(poem['lines'][0]['text'].startswith('白日依山尽'))
            self.assertFalse(poem['source']['verified'])
            self.assertTrue(db.is_file())
            record = json.loads((job/'selected-source.json').read_text())
            correction = Path(directory)/'correction.json'
            correction.write_text('{"title":"本地测试题名"}')
            run('correct', record['id'], correction)
            self.assertEqual(run('build')['records'], 2274)
            self.assertEqual(run('search', '本地测试题名', '--no-pinyin')['total'], 1)

    def test_install_clean_copy_repeat_and_refuse_conflicts(self):
        with tempfile.TemporaryDirectory() as directory:
            home = Path(directory)/'test home'
            target = home/'skills/living-poem'
            cmd = ['bash', str(ROOT/'install.sh')]
            env = {**os.environ, 'CODEX_HOME': str(home)}
            subprocess.run(cmd, env=env, cwd=directory, check=True, capture_output=True)
            for path in ('SKILL.md', 'scripts/pinyin/pnpm-lock.yaml', 'assets/fonts/OpenMono-Regular.ttf'):
                self.assertTrue((target/path).is_file())
            for name in ('work', 'outputs', 'local', '.env', 'scripts/pinyin/node_modules'):
                self.assertFalse((target/name).exists())
            subprocess.run(cmd, env=env, check=True, capture_output=True)
            (target/'SKILL.md').write_text('existing')
            self.assertNotEqual(subprocess.run(cmd, env=env, capture_output=True).returncode, 0)
            self.assertEqual((target/'SKILL.md').read_text(), 'existing')
            link = home/'other'
            link.symlink_to(ROOT, target_is_directory=True)
            subprocess.run(cmd + ['--target', str(link)], check=True, capture_output=True)
            self.assertTrue(link.is_symlink())

    def test_missing_python_check_never_runs_package_manager(self):
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            (folder/'dirname').symlink_to('/usr/bin/dirname')
            (folder/'brew').write_text('#!/bin/sh\necho called > "$MARKER"\n')
            (folder/'brew').chmod(0o755)
            marker = folder/'marker'
            result = subprocess.run(['/bin/bash', str(ROOT/'scripts/setup.sh'), '--poster', '--check'],
                                    env={'PATH': directory, 'MARKER': str(marker)}, capture_output=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(b'Python 3.10', result.stderr)
            self.assertFalse(marker.exists())

    def test_existing_pinyin_does_not_require_package_manager(self):
        with patch.object(setup, 'pinyin_ready', return_value=True), patch.object(setup, 'run') as run, \
                patch.object(setup.shutil, 'which', return_value='node') as which:
            self.assertEqual(setup.ensure_pinyin(), 'node')
            which.assert_called_once_with('node')
            run.assert_not_called()

    def test_missing_pinyin_uses_locked_install_and_rechecks(self):
        with patch.object(setup, 'pinyin_ready', side_effect=[False, True]) as ready, \
                patch.object(setup.shutil, 'which', side_effect=lambda name: name), patch.object(setup, 'run') as run:
            self.assertEqual(setup.ensure_pinyin(), 'node')
            self.assertEqual(ready.call_count, 2)
            run.assert_called_once_with(['pnpm', '--dir', setup.PINYIN, 'install', '--frozen-lockfile', '--ignore-scripts'])

    def test_missing_node_installs_then_validates_package(self):
        with patch.object(setup, 'pinyin_ready', side_effect=[False, False, False]), \
                patch.object(setup.shutil, 'which', side_effect=[None, 'node', None, 'npm']), \
                patch.object(setup, 'install_packages') as install, patch.object(setup, 'run') as run:
            with self.assertRaisesRegex(RuntimeError, 'pinyin-pro'):
                setup.ensure_pinyin()
            install.assert_called_once()
            self.assertIn('--ignore-scripts', run.call_args.args[0])

    def test_poster_does_not_probe_video_or_drop_voice_config(self):
        prior = {'voice_python': 'voice', 'model': 'weights'}
        with patch.object(setup, 'find_python', return_value='renderer') as find, \
                patch.object(setup, 'find_model') as model, patch.object(setup, 'find_font', return_value='font'), \
                patch.object(setup, 'previous_runtime', return_value=prior), patch.object(setup, 'write_json') as write, \
                patch.object(setup.shutil, 'which') as which, patch.object(setup, 'run') as run:
            setup.setup(poster=True, quiet=True)
            find.assert_called_once_with(video=False)
            model.assert_not_called()
            which.assert_not_called()
            run.assert_not_called()
            self.assertEqual(write.call_args.args[1]['model'], 'weights')

    def test_missing_model_downloads_once_with_existing_voice_environment(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(setup, 'HOME', Path(folder)), \
                patch.object(setup, 'find_python', side_effect=['render', 'voice', 'render', 'voice']), \
                patch.object(setup, 'find_model', side_effect=[None, 'cached']), \
                patch.object(setup, 'find_font', return_value='font'), patch.object(setup, 'python_ok', return_value=True), \
                patch.object(setup, 'model_complete', return_value=True), patch.object(setup, 'run') as run, \
                patch.object(setup.shutil, 'which', side_effect=lambda name: name), \
                patch.dict(os.environ, {'POETRY_RUNTIME': str(Path(folder)/'runtime.json')}), \
                contextlib.redirect_stderr(io.StringIO()):
            setup.setup(quiet=True)
            setup.setup(quiet=True)
            run.assert_called_once()
            command = run.call_args.args[0]
            self.assertEqual(command[:2], ['voice', '-c'])
            self.assertIn('snapshot_download', command[2])

    def test_render_only_rechecks_missing_ffprobe_without_installing_voice(self):
        with patch.object(setup, 'find_python', return_value='renderer'), patch.object(setup, 'find_model') as model, \
                patch.object(setup, 'find_font', return_value='font'), patch.object(setup, 'python_ok', return_value=True), \
                patch.object(setup.shutil, 'which', side_effect=lambda name: name == 'ffmpeg'), \
                patch.object(setup, 'system_install') as install, patch.object(setup, 'write_json') as write, \
                contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaisesRegex(RuntimeError, 'FFprobe'):
                setup.setup(render_only=True)
            install.assert_called_once_with(True, False)
            model.assert_not_called()
            write.assert_not_called()


if __name__ == '__main__':
    unittest.main()
