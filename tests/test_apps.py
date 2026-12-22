import importlib.machinery
import importlib.util
import io
import json
import plistlib
import tempfile
import unittest
from contextlib import redirect_stdout, redirect_stderr
from pathlib import Path
from unittest.mock import patch

loader = importlib.machinery.SourceFileLoader('apps', str(Path(__file__).resolve().parents[1] / 'skills/macos/scripts/macos-apps'))
spec = importlib.util.spec_from_loader(loader.name, loader)
apps = importlib.util.module_from_spec(spec)
loader.exec_module(apps)

META = json.dumps({'casks': [{'token': 'foo', 'artifacts': [{'app': ['Foo.app']}]}]})
ROW = {'path': '/Applications/Foo.app', 'name': 'Foo', 'version': '1', 'id': 'example.foo', 'app_store_receipt_hint': False}

class AppsTests(unittest.TestCase):
    def test_inventory_malformed_and_non_string(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            bundle = root / 'Foo.app/Contents'
            bundle.mkdir(parents=True)
            with (bundle / 'Info.plist').open('wb') as f:
                plistlib.dump({'CFBundleName': b'bad', 'CFBundleShortVersionString': '1'}, f)
            (root / 'Bad.app').mkdir()
            (root / 'Linked.app').symlink_to(bundle.parent)
            broken = root / 'Malformed.app/Contents'
            broken.mkdir(parents=True)
            (broken / 'Info.plist').write_bytes(b'<?xml version="1.0"?><plist><dict>')
            rows = apps.inventory([root])
            self.assertTrue(all('error' in row for row in rows[2:]))
            self.assertEqual(rows[1]['name'], 'Foo')
            self.assertIn('error', rows[0])
            json.dumps(rows)

    def test_inventory_denied(self):
        with patch.object(Path, 'iterdir', side_effect=PermissionError()):
            with self.assertRaises(RuntimeError):
                apps.inventory([Path('/fixture')])
        self.assertEqual(self.invoke(['list'], [], [{'error': 'denied'}])[0], 1)

    def test_artifacts(self):
        self.assertEqual(apps.artifacts(META, 'foo'), ['Foo.app'])
        for raw in ('{}', 'null', '{', json.dumps({'casks': [{'token': 'foo', 'artifacts': [{'app': ['../Foo.app']}]}]})):
            with self.assertRaises(RuntimeError): apps.artifacts(raw, 'foo')

    def test_ownership_refuses_ambiguity(self):
        for rows in ([], [ROW, ROW], [dict(ROW, app_store_receipt_hint=True)], [{'error': 'denied'}]):
            with self.assertRaises(RuntimeError): apps.compare_ownership(['Foo.app'], rows, True)
        with self.assertRaises(RuntimeError): apps.compare_ownership(['Foo.app'], [ROW], False)
        self.assertEqual(apps.compare_ownership(['Foo.app'], [ROW], True), [ROW])

    def invoke(self, args, responses, rows=None, after=None):
        inventories = [rows if rows is not None else [ROW], after if after is not None else []]
        with patch.dict(apps.os.environ, {'HOMEBREW_CASK_OPTS': ''}), \
                patch.object(apps.shutil, 'which', return_value='/brew'), \
                patch.object(apps, 'inventory', side_effect=inventories), \
                patch.object(apps, 'run', side_effect=responses) as run, \
                redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            return apps.main(args), run.call_args_list

    def test_dry_run_and_denied(self):
        code, calls = self.invoke(['remove', 'foo', '--dry-run'], ['foo 1', META])
        self.assertEqual(code, 0)
        self.assertEqual(len(calls), 2)
        self.assertEqual(self.invoke(['remove', 'foo'], [RuntimeError('denied')])[0], 1)

    def test_removal_and_failure(self):
        code, calls = self.invoke(['remove', 'foo'], ['foo 1', META, '', ''])
        self.assertEqual(code, 0)
        self.assertEqual(calls[2].args[0], ['/brew', 'uninstall', '--cask', 'foo'])
        self.assertEqual(self.invoke(['remove', 'foo'], ['foo 1', META, RuntimeError('failed'), 'foo 1'])[0], 1)
        self.assertEqual(self.invoke(['remove', 'foo'], ['foo 1', META, '', 'foo 1'])[0], 1)

    def test_invalid_and_collision(self):
        self.assertEqual(self.invoke(['install', '../foo'], [])[0], 1)
        self.assertEqual(self.invoke(['install', 'foo'], ['', META])[0], 1)
        self.assertEqual(self.invoke(['upgrade', 'foo'], ['bar 1', META])[0], 1)

    def test_install_upgrade_and_partial_results(self):
        install = ['', META, '', 'foo 1']
        self.assertEqual(self.invoke(['install', 'foo'], install, [], [ROW])[0], 0)
        self.assertEqual(self.invoke(['install', 'foo'], install, [], [])[0], 1)
        update = ['foo 1', META, '', 'foo 2']
        self.assertEqual(self.invoke(['upgrade', 'foo'], update, [ROW], [dict(ROW, version='2')])[0], 0)
        self.assertEqual(self.invoke(['upgrade', 'foo'], update, [ROW], [dict(ROW, id='other')])[0], 1)
        self.assertEqual(self.invoke(['remove', 'foo'], ['foo 1', META, '', ''], [ROW], [ROW])[0], 1)
        duplicate = dict(ROW, path='/Applications/Renamed.app')
        self.assertEqual(self.invoke(['remove', 'foo'], ['foo 1', META], [ROW, duplicate])[0], 1)

    def test_outdated(self):
        code, calls = self.invoke(['outdated'], ['foo 1 < 2'])
        self.assertEqual(code, 0)
        self.assertEqual(calls[0].args[0], ['/brew', 'outdated', '--cask', '--verbose'])

if __name__ == '__main__': unittest.main()
