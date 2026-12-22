"""Tests of the skills themselves: what each SKILL.md promises is what the scripts do.

They run the commands the skills document, the toolkit lookup through a symlink exactly as an installed skill does it,
and install.sh against a temporary skills directory. Nothing here touches ~/.claude or the network.
"""
import os
import re
import shlex
import subprocess
import tempfile
import unittest

import support
from support import read

SKILLS = os.path.join(support.ROOT, 'skills')
EXPECTED = ['drools-decision-model-project', 'drools-rules-project', 'drools-ruleflow-project', 'fact-model', 'kie-versions']
RUNTIME_SKILLS = {'drools-rules-project': 'rules', 'drools-decision-model-project': 'decision-model', 'drools-ruleflow-project': 'ruleflow'}
RUNTIMES = ['embedded', 'kogito-quarkus', 'kogito-spring-boot']
OLD_NAMES = ['kie-fact-model', 'kie-rules-project', 'kie-decision-model-project', 'kie-ruleflow-project']


def skill_text(name):
    return read(os.path.join(SKILLS, name, 'SKILL.md'))


def front_matter(name):
    m = re.match(r'---\n(.*?)\n---\n', skill_text(name), re.S)
    return dict(line.split(':', 1) for line in m.group(1).split('\n') if ':' in line)


def bash_blocks(name):
    return re.findall(r'```bash\n(.*?)```', skill_text(name), re.S)


def run_bash(script, env=None, cwd=None):
    full = dict(os.environ)
    full.update(env or {})
    return subprocess.run(['bash', '-c', script], capture_output=True, text=True, env=full, cwd=cwd, timeout=120)


def lookup_snippet(name):
    return next(b for b in bash_blocks(name) if 'KDS_HOME=""' in b)


class Naming(unittest.TestCase):
    def test_the_skills_are_exactly_the_five_with_these_names(self):
        self.assertEqual(sorted(EXPECTED), sorted(d for d in os.listdir(SKILLS) if os.path.isdir(os.path.join(SKILLS, d))))

    def test_each_folder_name_equals_the_name_in_its_front_matter(self):
        for name in EXPECTED:
            with self.subTest(skill=name):
                self.assertEqual(name, front_matter(name)['name'].strip())

    def test_each_skill_has_a_description_with_trigger_phrases(self):
        for name in EXPECTED:
            with self.subTest(skill=name):
                description = front_matter(name)['description']
                self.assertGreater(len(description), 80)
                self.assertRegex(description, r'Use when the user asks')

    def test_the_old_kie_prefixed_names_are_gone_everywhere(self):
        hits = []
        for root, dirs, files in os.walk(support.ROOT):
            dirs[:] = [d for d in dirs if d not in ('.git', 'target', '__pycache__')]
            for f in files:
                if f.endswith(('.png', '.pyc', '.jar')) or f == 'test_skills.py':
                    continue
                path = os.path.join(root, f)
                try:
                    text = read(path)
                except UnicodeDecodeError:
                    continue
                hits += [path for old in OLD_NAMES if old in text]
        self.assertEqual([], hits)

    def test_the_package_keeps_its_name(self):
        self.assertIn('"name": "kie-drools-skills"', read(os.path.join(support.ROOT, '.claude-plugin', 'plugin.json')))

    def test_the_root_readme_and_the_skills_readme_list_every_skill(self):
        for doc in (os.path.join(support.ROOT, 'README.md'), os.path.join(SKILLS, 'README.md')):
            text = read(doc)
            for name in EXPECTED:
                self.assertIn('`%s`' % name, text, '%s is missing %s' % (os.path.basename(os.path.dirname(doc)) or 'root', name))

    def test_the_decision_model_skill_says_it_makes_a_single_dmn_project(self):
        self.assertIn('single DMN', front_matter('drools-decision-model-project')['description'])


class SamplePrompts(unittest.TestCase):
    """The skills README lists sample prompts for every skill."""

    def section(self, name):
        text = read(os.path.join(SKILLS, 'README.md'))
        m = re.search(r'### `%s`\n(.*?)(?=\n### |\n---|\Z)' % re.escape(name), text, re.S)
        self.assertTrue(m, 'no sample prompts for ' + name)
        return m.group(1)

    def test_every_skill_has_at_least_four_sample_prompts_in_quotes(self):
        for name in EXPECTED:
            with self.subTest(skill=name):
                self.assertGreaterEqual(len(re.findall(r'\| "[^"\n]+', self.section(name))), 4)

    def test_the_prompts_name_only_runtimes_and_options_the_skills_accept(self):
        for name in RUNTIME_SKILLS:
            text = self.section(name)
            self.assertRegex(text, r'(?i)quarkus')
            self.assertNotRegex(text, r'(?i)kie server|archetype|jbpm')

    def test_each_skills_prompts_use_the_words_its_description_triggers_on(self):
        first_words = {'fact-model': 'fact model', 'drools-rules-project': 'rules project', 'drools-decision-model-project': 'DMN',
                       'drools-ruleflow-project': 'ruleflow', 'kie-versions': 'version'}
        for name, phrase in first_words.items():
            with self.subTest(skill=name):
                self.assertIn(phrase.lower(), self.section(name).lower())

    def test_the_root_readme_points_at_them(self):
        self.assertIn('skills/README.md#sample-prompts', read(os.path.join(support.ROOT, 'README.md')))


class RuntimeOption(unittest.TestCase):
    """Embedded, Kogito on Quarkus or Kogito on Spring Boot is a choice for the rules, decision model and ruleflow skills only."""

    def test_the_three_project_skills_offer_all_three_runtimes_with_embedded_as_the_default(self):
        for name in RUNTIME_SKILLS:
            with self.subTest(skill=name):
                text = skill_text(name)
                for runtime in RUNTIMES:
                    self.assertIn(runtime, text)
                self.assertRegex(text, r'\| Runtime \| `embedded` \|')

    def test_the_fact_model_skill_has_no_runtime_choice(self):
        text = skill_text('fact-model')
        self.assertNotIn('kogito-quarkus', text)
        self.assertIn('not applicable', text.lower())

    def test_the_scaffold_has_a_template_for_every_offered_combination(self):
        for kind in RUNTIME_SKILLS.values():
            for variant in ('embedded', 'quarkus', 'spring-boot'):
                self.assertTrue(os.path.isfile(os.path.join(support.ROOT, 'templates', kind, variant, 'pom.xml')), '%s/%s' % (kind, variant))
        self.assertTrue(os.path.isfile(os.path.join(support.ROOT, 'templates', 'fact-model', 'jar', 'pom.xml')))


class DocumentedCommands(unittest.TestCase):
    """Run the scaffold command that each SKILL.md documents, with its placeholders filled in."""

    def scaffold_command(self, name):
        block = next(b for b in bash_blocks(name) if 'python3 "$KDS_HOME/scripts/scaffold.py"' in b)
        command = block.replace('\\\n', ' ')
        command = re.sub(r'\s*\[[^\]]*\]', '', command)           # optional arguments in [...]
        return ' '.join(command.split())

    def generate(self, name, runtime=None):
        out = os.path.join(tempfile.mkdtemp(), 'project')
        command = self.scaffold_command(name).replace('$KDS_HOME', shlex.quote(support.ROOT))
        command = command.replace('<name>', 'skill-check').replace('<out>', out)
        if runtime:
            command = re.sub(r'<embedded\|kogito-quarkus\|kogito-spring-boot>', runtime, command)
        command += ' --out %s --kie-version 10.2.0 --quiet' % shlex.quote(out)
        result = run_bash(command)
        self.assertEqual(0, result.returncode, command + '\n' + result.stderr)
        return out

    def test_the_documented_command_of_each_runtime_skill_creates_every_runtime(self):
        for name, kind in RUNTIME_SKILLS.items():
            for runtime in RUNTIMES:
                with self.subTest(skill=name, runtime=runtime):
                    out = self.generate(name, runtime)
                    self.assertTrue(os.path.isfile(os.path.join(out, 'pom.xml')))
                    self.assertTrue(os.path.isfile(os.path.join(out, 'README.md')))
                    pom = read(os.path.join(out, 'pom.xml'))
                    expected = {'embedded': 'rules-engine-adaptors', 'kogito-quarkus': 'quarkus', 'kogito-spring-boot': 'spring-boot'}[runtime]
                    self.assertIn(expected, pom)

    def test_the_documented_command_of_the_fact_model_skill_creates_a_plain_jar(self):
        out = self.generate('fact-model')
        pom = read(os.path.join(out, 'pom.xml'))
        self.assertIn('<packaging>jar</packaging>', pom)
        self.assertNotRegex(re.sub(r'<!--.*?-->', '', pom, flags=re.S), r'drools|kogito|quarkus|spring')

    def test_each_skill_creates_the_kind_it_is_named_for(self):
        expectations = {'drools-decision-model-project': ('.dmn', True), 'drools-ruleflow-project': ('.bpmn', True), 'drools-rules-project': ('.drl', True)}
        for name, (extension, _) in expectations.items():
            with self.subTest(skill=name):
                out = self.generate(name, 'embedded')
                found = [f for _, _, files in os.walk(os.path.join(out, 'src', 'main')) for f in files if f.endswith(extension)]
                self.assertTrue(found, 'no %s file generated by %s' % (extension, name))

    def test_the_decision_model_skill_makes_a_single_dmn_project_without_drl_or_bpmn(self):
        out = self.generate('drools-decision-model-project', 'kogito-quarkus')
        files = [f for _, _, fs in os.walk(os.path.join(out, 'src', 'main')) for f in fs]
        self.assertEqual(1, len([f for f in files if f.endswith('.dmn')]))
        self.assertEqual([], [f for f in files if f.endswith(('.drl', '.bpmn'))])

    def test_the_ruleflow_skill_makes_one_bpmn_one_dmn_and_drl(self):
        out = self.generate('drools-ruleflow-project', 'kogito-quarkus')
        files = [f for _, _, fs in os.walk(os.path.join(out, 'src', 'main')) for f in fs]
        for extension in ('.bpmn', '.dmn', '.drl'):
            self.assertTrue([f for f in files if f.endswith(extension)], extension)
        self.assertEqual([], [f for f in files if f.endswith('.bpmn2')])

    def test_the_version_skill_points_at_a_script_that_exists_and_answers_help(self):
        script = os.path.join(support.ROOT, 'scripts', 'latest-kie-version.sh')
        self.assertTrue(os.access(script, os.X_OK))
        self.assertIn('latest-kie-version.sh', skill_text('kie-versions'))
        result = run_bash('"%s" --help' % script)
        self.assertEqual(0, result.returncode, result.stderr)
        self.assertIn('Usage', result.stdout)


class ToolkitLookup(unittest.TestCase):
    """The snippet at the top of every skill finds the repository however the skill was installed."""

    def lookup(self, name, env, cwd=None):
        result = run_bash(lookup_snippet(name) + '\necho "$KDS_HOME"', env=env, cwd=cwd)
        self.assertEqual(0, result.returncode, result.stderr)
        return result.stdout.strip().splitlines()[-1]

    def clean_env(self, **extra):
        env = {'KIE_DROOLS_SKILLS_HOME': '', 'CLAUDE_PLUGIN_ROOT': '', 'CLAUDE_SKILL_DIR': '', 'CLAUDE_SKILLS_DIR': tempfile.mkdtemp()}
        env.update(extra)
        return env

    def test_every_skill_finds_the_repository_through_an_explicit_variable(self):
        for name in EXPECTED:
            with self.subTest(skill=name):
                found = self.lookup(name, self.clean_env(KIE_DROOLS_SKILLS_HOME=support.ROOT))
                self.assertEqual(os.path.realpath(support.ROOT), found)

    def test_every_skill_finds_the_repository_as_a_plugin(self):
        for name in EXPECTED:
            with self.subTest(skill=name):
                found = self.lookup(name, self.clean_env(CLAUDE_PLUGIN_ROOT=support.ROOT))
                self.assertEqual(os.path.realpath(support.ROOT), found)

    def test_every_skill_finds_the_repository_through_the_symlink_install_sh_creates(self):
        target = tempfile.mkdtemp()
        result = subprocess.run([os.path.join(support.ROOT, 'install.sh'), '--target', target], capture_output=True, text=True)
        self.assertEqual(0, result.returncode, result.stderr)
        for name in EXPECTED:
            with self.subTest(skill=name):
                linked = os.path.join(target, name)
                self.assertTrue(os.path.islink(linked))
                # from the skill's own directory, which is how the lookup's last fallback works
                found = self.lookup(name, self.clean_env(CLAUDE_SKILL_DIR=linked))
                self.assertEqual(os.path.realpath(support.ROOT), found)
                # and from the marker file install.sh wrote
                found = self.lookup(name, self.clean_env(CLAUDE_SKILLS_DIR=target))
                self.assertEqual(os.path.realpath(support.ROOT), found)

    def test_the_lookup_says_not_found_instead_of_guessing(self):
        env = self.clean_env()
        env['HOME'] = tempfile.mkdtemp()
        result = run_bash(lookup_snippet('fact-model'), env=env, cwd=tempfile.mkdtemp())
        self.assertIn('NOT FOUND', result.stdout)


class Installer(unittest.TestCase):
    def install(self, *args):
        return subprocess.run([os.path.join(support.ROOT, 'install.sh')] + list(args), capture_output=True, text=True)

    def test_install_links_exactly_the_five_skills_and_writes_the_marker(self):
        target = tempfile.mkdtemp()
        self.assertEqual(0, self.install('--target', target).returncode)
        self.assertEqual(sorted(EXPECTED), sorted(n for n in os.listdir(target) if not n.startswith('.')))
        self.assertEqual(os.path.realpath(support.ROOT), read(os.path.join(target, '.kie-drools-skills-home')).strip())
        for name in EXPECTED:
            self.assertTrue(os.path.isfile(os.path.join(target, name, 'SKILL.md')), name)

    def test_install_twice_refreshes_the_links(self):
        target = tempfile.mkdtemp()
        self.install('--target', target)
        again = self.install('--target', target)
        self.assertEqual(0, again.returncode, again.stderr)
        self.assertIn('Installed 5 skill(s)', again.stdout)

    def test_a_skill_with_the_same_name_that_is_not_ours_is_left_alone(self):
        target = tempfile.mkdtemp()
        mine = os.path.join(target, 'fact-model')
        os.makedirs(mine)
        support.write(os.path.join(mine, 'SKILL.md'), 'someone else\'s skill')
        result = self.install('--target', target)
        self.assertEqual(0, result.returncode)
        self.assertIn('skip  fact-model', result.stdout)
        self.assertEqual("someone else's skill", read(os.path.join(mine, 'SKILL.md')))
        self.assertFalse(os.path.islink(mine))

    def test_uninstall_removes_only_our_links_and_the_marker(self):
        target = tempfile.mkdtemp()
        self.install('--target', target)
        other = os.path.join(target, 'unrelated-skill')
        os.makedirs(other)
        self.assertEqual(0, self.install('--target', target, '--uninstall').returncode)
        self.assertEqual(['unrelated-skill'], sorted(os.listdir(target)))

    def test_an_unknown_option_is_rejected(self):
        self.assertEqual(2, self.install('--frobnicate').returncode)


if __name__ == '__main__':
    unittest.main()
