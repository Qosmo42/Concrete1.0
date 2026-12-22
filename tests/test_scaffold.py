import os
import stat
import tempfile
import unittest
from unittest import mock

import support
from support import captured, read, write

scaffold = support.load('scaffold_under_test', 'scripts/scaffold.py')

COMBINATIONS = [('fact-model', 'embedded')] + [(k, r) for k in ('rules', 'decision-model', 'ruleflow')
                                               for r in ('embedded', 'kogito-quarkus', 'kogito-spring-boot')]


def generate(*args):
    """Run the scaffold in a fresh directory.  Returns (exit code, output directory, stdout, stderr)."""
    tmp = tempfile.mkdtemp()
    out = os.path.join(tmp, 'project')
    with captured() as (o, e):
        try:
            code = scaffold.main(list(args) + ['--out', out])
        except SystemExit as exit_:
            code = exit_.code
    return code, out, o.getvalue(), e.getvalue()


class SmallFunctions(unittest.TestCase):
    def test_title_case_splits_on_hyphens_underscores_dots(self):
        self.assertEqual('Claims Management Rules', scaffold.title_case('claims-management-rules'))
        self.assertEqual('A B C', scaffold.title_case('a_b.c'))
        self.assertEqual('', scaffold.title_case(''))

    def test_dmn_namespace_reverses_the_domain(self):
        self.assertEqual('https://rulesninja.com/rules/dmn/claims', scaffold.dmn_namespace('com.rulesninja.rules', 'claims'))
        self.assertEqual('https://acme.org/finance/risk/dmn/scoring', scaffold.dmn_namespace('org.acme.finance.risk', 'scoring'))

    def test_dmn_namespace_for_a_two_part_group_has_no_empty_path_segment(self):
        self.assertEqual('https://acme.com/dmn/scoring', scaffold.dmn_namespace('com.acme', 'scoring'))

    def test_dmn_namespace_for_a_single_word_group(self):
        self.assertEqual('https://acme.example/dmn/x', scaffold.dmn_namespace('acme', 'x'))

    def test_is_text(self):
        self.assertTrue(scaffold.is_text('plain'.encode()))
        self.assertTrue(scaffold.is_text('café'.encode('utf-8')))
        self.assertFalse(scaffold.is_text(b'\x89PNG\r\n\x1a\n\x00\x00'))
        self.assertFalse(scaffold.is_text(b'\xff\xfe\xfa'))

    def test_substitute_replaces_known_placeholders_with_or_without_spaces(self):
        self.assertEqual('a-1-b-1', scaffold.substitute('a-{{v}}-b-{{ v }}', {'v': '1'}, 'x'))

    def test_substitute_rejects_an_unknown_placeholder_and_names_the_file(self):
        with self.assertRaises(SystemExit) as raised:
            scaffold.substitute('{{nope}}', {'v': '1'}, 'templates/x.txt')
        self.assertIn('nope', str(raised.exception))
        self.assertIn('templates/x.txt', str(raised.exception))

    def test_substitute_leaves_other_braces_alone(self):
        self.assertEqual('${x} {y} {{{', scaffold.substitute('${x} {y} {{{', {}, 'x'))


class Latest(unittest.TestCase):
    def test_latest_version_reads_the_release_element(self):
        with mock.patch.object(scaffold, 'fetch', return_value='<metadata><versioning><release>10.9.1</release></versioning></metadata>'):
            self.assertEqual('10.9.1', scaffold.latest_kie_version())

    def test_latest_version_is_none_when_central_is_unreachable(self):
        with mock.patch.object(scaffold, 'fetch', return_value=None):
            self.assertIsNone(scaffold.latest_kie_version())

    def test_latest_version_is_none_for_unexpected_metadata(self):
        with mock.patch.object(scaffold, 'fetch', return_value='<metadata/>'):
            self.assertIsNone(scaffold.latest_kie_version())

    def test_known_release_needs_no_network(self):
        with mock.patch.object(scaffold, 'fetch', side_effect=AssertionError('must not fetch')):
            self.assertEqual({'quarkus': '3.27.2', 'spring-boot': '3.5.10'}, scaffold.platform_versions('10.2.0'))

    def test_unknown_release_reads_the_kogito_bom(self):
        pom = '<version.io.quarkus>9.9.9</version.io.quarkus><version.org.springframework.boot>8.8.8</version.org.springframework.boot>'
        with mock.patch.object(scaffold, 'fetch', return_value=pom):
            self.assertEqual({'quarkus': '9.9.9', 'spring-boot': '8.8.8'}, scaffold.platform_versions('11.0.0'))

    def test_unknown_release_without_network_falls_back_with_a_warning(self):
        with mock.patch.object(scaffold, 'fetch', return_value=None), captured() as (_, err):
            found = scaffold.platform_versions('11.0.0')
        self.assertEqual('3.27.2', found['quarkus'])
        self.assertEqual('3.5.10', found['spring-boot'])
        self.assertIn('warning', err.getvalue())


class Render(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.src = os.path.join(self.tmp, 'src')
        self.out = os.path.join(self.tmp, 'out')
        self.values = {'name': 'demo', 'package': 'com.acme', 'packagePath': 'com/acme'}

    def test_package_directory_and_placeholders_in_names_and_contents(self):
        write(os.path.join(self.src, 'src/main/java/__package__/{{name}}/Hello.java'), 'package {{package}}.{{name}};\n')
        write(os.path.join(self.src, '{{name}}.txt'), 'for {{ name }}')
        count = scaffold.render(self.src, self.out, self.values)
        self.assertEqual(2, count)
        self.assertEqual('package com.acme.demo;\n', read(os.path.join(self.out, 'src/main/java/com/acme/demo/Hello.java')))
        self.assertEqual('for demo', read(os.path.join(self.out, 'demo.txt')))

    def test_binary_files_are_copied_byte_for_byte(self):
        blob = b'\x89PNG\x00{{name}}\xff'
        os.makedirs(self.src)
        with open(os.path.join(self.src, 'logo.png'), 'wb') as fh:
            fh.write(blob)
        scaffold.render(self.src, self.out, self.values)
        with open(os.path.join(self.out, 'logo.png'), 'rb') as fh:
            self.assertEqual(blob, fh.read())

    def test_ds_store_is_skipped(self):
        write(os.path.join(self.src, '.DS_Store'), 'junk')
        write(os.path.join(self.src, 'a.txt'), 'a')
        self.assertEqual(1, scaffold.render(self.src, self.out, self.values))
        self.assertFalse(os.path.exists(os.path.join(self.out, '.DS_Store')))

    def test_the_executable_bit_survives(self):
        path = write(os.path.join(self.src, 'run.sh'), '#!/bin/sh\n')
        os.chmod(path, 0o755)
        scaffold.render(self.src, self.out, self.values)
        self.assertTrue(os.stat(os.path.join(self.out, 'run.sh')).st_mode & stat.S_IXUSR)

    def test_an_unknown_placeholder_in_a_file_name_stops_the_render(self):
        write(os.path.join(self.src, '{{oops}}.txt'), 'x')
        with self.assertRaises(SystemExit):
            scaffold.render(self.src, self.out, self.values)


class Validation(unittest.TestCase):
    def rejected(self, *args):
        code, out, _, err = generate(*args)
        self.assertEqual(2, code, err)
        self.assertFalse(os.path.exists(out), 'nothing may be created for rejected input')
        return err

    def test_project_names_must_be_lower_case_with_single_hyphens(self):
        for bad in ('Bad', 'bad_name', '-bad', 'bad-', 'bad--name', '1bad', 'bad name', 'bad.name'):
            with self.subTest(name=bad):
                self.rejected('--kind', 'rules', '--name', bad, '--kie-version', '10.2.0')

    def test_a_kind_and_a_name_are_required(self):
        self.rejected('--name', 'x')
        self.rejected('--kind', 'rules')

    def test_an_unknown_kind_or_runtime_is_rejected(self):
        self.rejected('--kind', 'workflow', '--name', 'x')
        self.rejected('--kind', 'rules', '--name', 'x', '--runtime', 'kie-server')

    def test_group_id_and_package_are_checked(self):
        self.rejected('--kind', 'rules', '--name', 'x', '--group-id', 'com..bad', '--kie-version', '10.2.0')
        self.rejected('--kind', 'rules', '--name', 'x', '--package', 'Com.Upper', '--kie-version', '10.2.0')

    def test_a_non_empty_target_is_never_overwritten(self):
        tmp = tempfile.mkdtemp()
        keep = write(os.path.join(tmp, 'existing.txt'), 'precious')
        with captured() as (_, err):
            code = scaffold.main(['--kind', 'rules', '--name', 'x', '--out', tmp, '--kie-version', '10.2.0'])
        self.assertEqual(2, code)
        self.assertIn('refusing', err.getvalue())
        self.assertEqual('precious', read(keep))

    def test_an_empty_existing_target_is_allowed(self):
        tmp = tempfile.mkdtemp()
        with captured():
            code = scaffold.main(['--kind', 'fact-model', '--name', 'x', '--out', tmp, '--kie-version', '10.2.0', '--quiet'])
        self.assertEqual(0, code)
        self.assertTrue(os.path.isfile(os.path.join(tmp, 'pom.xml')))


class Generation(unittest.TestCase):
    def test_list_shows_every_kind_and_its_runtimes(self):
        with captured() as (out, _):
            self.assertEqual(0, scaffold.main(['--list']))
        text = out.getvalue()
        for kind in scaffold.KINDS:
            self.assertIn(kind, text)
        self.assertIn('embedded, quarkus, spring-boot', text)

    def test_every_combination_generates_a_complete_project(self):
        for kind, runtime in COMBINATIONS:
            with self.subTest(kind=kind, runtime=runtime):
                code, out, stdout, err = generate('--kind', kind, '--runtime', runtime, '--name', 'sample-app', '--kie-version', '10.2.0')
                self.assertEqual(0, code, err)
                for needed in ('pom.xml', 'README.md'):
                    self.assertTrue(os.path.isfile(os.path.join(out, needed)), needed)
                self.assertTrue(os.path.isdir(os.path.join(out, 'src', 'test')), 'every generated project ships tests')
                self.assertTrue(os.listdir(os.path.join(out, 'docs', 'images')), 'brand images are copied in')
                self.assertIn('Next steps', stdout)

    def test_no_placeholder_is_left_behind_in_any_generated_file(self):
        for kind, runtime in COMBINATIONS:
            code, out, _, _ = generate('--kind', kind, '--runtime', runtime, '--name', 'sample-app', '--kie-version', '10.2.0', '--quiet')
            for root, _, files in os.walk(out):
                for f in files:
                    self.assertNotIn('{{', f)
                    with open(os.path.join(root, f), 'rb') as fh:
                        data = fh.read()
                    if scaffold.is_text(data):
                        self.assertNotIn('{{', data.decode(), os.path.join(root, f))

    def test_versions_reach_the_pom(self):
        _, out, _, _ = generate('--kind', 'rules', '--runtime', 'kogito-quarkus', '--name', 'q', '--kie-version', '10.2.0', '--quiet')
        pom = read(os.path.join(out, 'pom.xml'))
        self.assertIn('10.2.0', pom)
        self.assertIn('3.27.2', pom)
        self.assertNotIn('3.5.10', pom)
        _, out, _, _ = generate('--kind', 'rules', '--runtime', 'kogito-spring-boot', '--name', 's', '--kie-version', '10.2.0', '--quiet')
        pom = read(os.path.join(out, 'pom.xml'))
        self.assertIn('3.5.10', pom)
        self.assertNotIn('3.27.2', pom)

    def test_embedded_projects_depend_on_the_adaptors_at_the_requested_version(self):
        _, out, _, _ = generate('--kind', 'decision-model', '--runtime', 'embedded', '--name', 'e', '--kie-version', '10.2.0',
                                '--adaptors-version', '7.7.7', '--quiet')
        pom = read(os.path.join(out, 'pom.xml'))
        self.assertIn('rules-engine-adaptors', pom)
        self.assertIn('7.7.7', pom)

    def test_group_id_and_package_become_directories_and_package_statements(self):
        _, out, _, _ = generate('--kind', 'rules', '--runtime', 'embedded', '--name', 'acme-rules', '--group-id', 'org.acme.rules',
                                '--package', 'org.acme.rules.pricing', '--kie-version', '10.2.0', '--quiet')
        java = [os.path.join(r, f) for r, _, fs in os.walk(os.path.join(out, 'src')) for f in fs if f.endswith('.java')]
        self.assertTrue(java)
        for f in java:
            self.assertIn('org/acme/rules/pricing', f)
            self.assertIn('package org.acme.rules.pricing', read(f))
        self.assertIn('<groupId>org.acme.rules</groupId>', read(os.path.join(out, 'pom.xml')))

    def test_runtime_aliases_are_accepted(self):
        for alias in ('quarkus', 'springboot', 'spring-boot'):
            code, out, _, err = generate('--kind', 'rules', '--runtime', alias, '--name', 'a', '--kie-version', '10.2.0', '--quiet')
            self.assertEqual(0, code, err)

    def test_a_fact_model_ignores_the_runtime(self):
        a = generate('--kind', 'fact-model', '--runtime', 'embedded', '--name', 'f', '--kie-version', '10.2.0', '--quiet')
        b = generate('--kind', 'fact-model', '--runtime', 'kogito-quarkus', '--name', 'f', '--kie-version', '10.2.0', '--quiet')
        self.assertEqual(sorted(os.listdir(a[1])), sorted(os.listdir(b[1])))

    def test_latest_asks_maven_central_and_falls_back_with_a_warning(self):
        with mock.patch.object(scaffold, 'fetch', return_value=None):
            code, out, _, err = generate('--kind', 'rules', '--runtime', 'embedded', '--name', 'f', '--quiet')
        self.assertEqual(0, code)
        self.assertIn('not reachable', err)
        self.assertIn(scaffold.DEFAULT_KIE_VERSION, read(os.path.join(out, 'pom.xml')))

    def test_latest_uses_the_newest_release_when_central_answers(self):
        xml = '<release>10.2.0</release>'
        with mock.patch.object(scaffold, 'fetch', return_value=xml):
            code, out, stdout, _ = generate('--kind', 'fact-model', '--name', 'f')
        self.assertEqual(0, code)
        self.assertIn('KIE 10.2.0', stdout)

    def test_ruleflow_templates_use_the_bpmn_extension(self):
        _, out, _, _ = generate('--kind', 'ruleflow', '--runtime', 'embedded', '--name', 'r', '--kie-version', '10.2.0', '--quiet')
        found = [f for _, _, fs in os.walk(out) for f in fs if f.startswith('DiscountFlow')]
        self.assertIn('DiscountFlow.bpmn', found)
        self.assertNotIn('DiscountFlow.bpmn2', found)


if __name__ == '__main__':
    unittest.main()
