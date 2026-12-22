import json
import os
import tempfile
import unittest
from unittest import mock

import support
from support import captured, read, write

version = support.load('version_under_test', 'scripts/version.py')

ROOT_POM = '''<project><artifactId>rules-demos</artifactId>
    <version>0.0.1</version></project>'''
MODULE_POM = '''<project><parent>
    <groupId>com.rulesninja.rules</groupId>
    <artifactId>rules-demos-embedded</artifactId>
    <version>0.0.1</version>
</parent></project>'''
README = 'Title <!-- version -->0.0.1<!-- /version --> end'


class VersionTest(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        patcher = mock.patch.object(version, 'ROOT', self.root)
        patcher.start()
        self.addCleanup(patcher.stop)
        write(os.path.join(self.root, 'VERSION'), '0.3.7\n')
        write(os.path.join(self.root, 'pom.xml'), ROOT_POM)
        write(os.path.join(self.root, 'embedded/app/pom.xml'), MODULE_POM)
        write(os.path.join(self.root, '.claude-plugin/plugin.json'), json.dumps({'name': 'x', 'version': '0.0.1'}, indent=2))
        write(os.path.join(self.root, 'docs/guide.md'), README)

    def run_cmd(self, *args):
        with captured() as (out, _):
            version.main(['version.py'] + list(args))
        return out.getvalue()

    def current(self):
        return read(os.path.join(self.root, 'VERSION')).strip()

    def test_check_names_every_file_that_disagrees(self):
        with self.assertRaises(SystemExit) as raised:
            self.run_cmd('check')
        message = str(raised.exception)
        for stale in ('pom.xml', os.path.join('embedded', 'app', 'pom.xml'), 'plugin.json', os.path.join('docs', 'guide.md')):
            self.assertIn(stale, message)

    def test_sync_writes_the_version_everywhere_and_check_then_passes(self):
        self.run_cmd('sync')
        self.assertIn('<version>0.3.7</version>', read(os.path.join(self.root, 'pom.xml')))
        self.assertIn('<version>0.3.7</version>', read(os.path.join(self.root, 'embedded/app/pom.xml')))
        self.assertEqual('0.3.7', json.loads(read(os.path.join(self.root, '.claude-plugin/plugin.json')))['version'])
        self.assertIn('<!-- version -->0.3.7<!-- /version -->', read(os.path.join(self.root, 'docs/guide.md')))
        self.assertIn('consistent', self.run_cmd('check'))

    def test_sync_changes_only_the_version_not_the_rest_of_the_file(self):
        self.run_cmd('sync')
        self.assertEqual(MODULE_POM.replace('0.0.1', '0.3.7'), read(os.path.join(self.root, 'embedded/app/pom.xml')))

    def test_sync_twice_changes_nothing_the_second_time(self):
        self.run_cmd('sync')
        self.assertIn('nothing to change', self.run_cmd('sync'))

    def test_the_parent_of_another_group_is_left_alone(self):
        other = '<project><parent><groupId>org.springframework.boot</groupId><artifactId>rules-demos-x</artifactId><version>1.2.3</version></parent></project>'
        write(os.path.join(self.root, 'other/pom.xml'), other)
        self.run_cmd('sync')
        self.assertEqual(other, read(os.path.join(self.root, 'other/pom.xml')))

    def test_files_under_target_are_ignored(self):
        stale = write(os.path.join(self.root, 'embedded/app/target/pom.xml'), MODULE_POM)
        self.run_cmd('sync')
        self.assertEqual(MODULE_POM, read(stale))

    def test_minor_bumps_the_second_number_and_resets_the_third(self):
        self.run_cmd('minor')
        self.assertEqual('0.4.0', self.current())
        self.assertIn('<version>0.4.0</version>', read(os.path.join(self.root, 'pom.xml')))

    def test_release_sets_an_explicit_version(self):
        self.run_cmd('release', '1.0.0')
        self.assertEqual('1.0.0', self.current())
        self.assertEqual('1.0.0', json.loads(read(os.path.join(self.root, '.claude-plugin/plugin.json')))['version'])

    def test_release_rejects_a_malformed_version(self):
        for bad in ('1.0', 'v1.0.0', '1.0.0-rc1', ''):
            with self.subTest(version=bad):
                with self.assertRaises(SystemExit):
                    self.run_cmd('release', bad) if bad else self.run_cmd('release')
        self.assertEqual('0.3.7', self.current())

    def test_commit_bump_adds_one_to_the_commit_counter(self):
        with mock.patch.object(version, 'staged', return_value=['src/a.py']), mock.patch.object(version.subprocess, 'run') as git:
            self.run_cmd('commit-bump')
        self.assertEqual('0.3.8', self.current())
        self.assertIn('<version>0.3.8</version>', read(os.path.join(self.root, 'pom.xml')))
        staged_args = git.call_args[0][0]
        self.assertEqual(['git', 'add', 'VERSION'], staged_args[:3])
        self.assertTrue(any(a.endswith('pom.xml') for a in staged_args), 'the synced files are staged too')

    def test_commit_bump_leaves_a_deliberate_version_change_alone(self):
        write(os.path.join(self.root, 'VERSION'), '0.5.0\n')
        with mock.patch.object(version, 'staged', return_value=['VERSION']), mock.patch.object(version.subprocess, 'run'):
            self.run_cmd('commit-bump')
        self.assertEqual('0.5.0', self.current(), 'a commit that already changes VERSION is not bumped again')
        self.assertIn('<version>0.5.0</version>', read(os.path.join(self.root, 'pom.xml')))

    def test_a_damaged_version_file_stops_every_bump(self):
        write(os.path.join(self.root, 'VERSION'), 'banana\n')
        for cmd in ('minor',):
            with self.assertRaises(SystemExit):
                self.run_cmd(cmd)
        with mock.patch.object(version, 'staged', return_value=[]), self.assertRaises(SystemExit):
            self.run_cmd('commit-bump')

    def test_an_unknown_command_prints_the_usage(self):
        with self.assertRaises(SystemExit) as raised:
            self.run_cmd('frobnicate')
        self.assertIn('sync', str(raised.exception))


class RealRepository(unittest.TestCase):
    """The checked-in repository must agree with its own VERSION file."""

    def test_this_repository_is_in_sync(self):
        real = support.load('version_real', 'scripts/version.py')
        self.assertEqual([], real.apply(False))


if __name__ == '__main__':
    unittest.main()
