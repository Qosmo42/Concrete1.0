"""Static checks over every template and skill, without building anything (scripts/verify-templates.sh does the building)."""
import os
import re
import unittest

import support
from support import read

TEMPLATES = os.path.join(support.ROOT, 'templates')
SKILLS = os.path.join(support.ROOT, 'skills')
BINARY = ('.png', '.jpg', '.svg', '.ico', '.jar', '.pyc')
VENDOR = re.compile(r'\b(ibm|bamoe)\b', re.IGNORECASE)


def files(base):
    for root, dirs, names in os.walk(base):
        dirs[:] = [d for d in dirs if d not in ('__pycache__', '.git', 'target')]
        for n in names:
            if n != '.DS_Store':
                yield os.path.join(root, n)


def text_files(base):
    return [f for f in files(base) if not f.endswith(BINARY)]


def projects():
    """Every directory under templates/ that holds a pom.xml, i.e. one project template."""
    return sorted(os.path.dirname(f) for f in files(TEMPLATES) if os.path.basename(f) == 'pom.xml')


class Structure(unittest.TestCase):
    def test_there_is_a_template_for_every_kind_and_runtime(self):
        found = {os.path.relpath(p, TEMPLATES) for p in projects()}
        expected = {'fact-model/jar'} | {'%s/%s' % (k, r) for k in ('rules', 'decision-model', 'ruleflow') for r in ('embedded', 'quarkus', 'spring-boot')}
        self.assertEqual(expected, found)

    def test_every_template_ships_a_readme_and_tests(self):
        for project in projects():
            with self.subTest(project=os.path.relpath(project, TEMPLATES)):
                self.assertTrue(os.path.isfile(os.path.join(project, 'README.md')))
                self.assertTrue(any(f.endswith('.java') for f in files(os.path.join(project, 'src', 'test'))), 'no test sources')

    def test_every_skill_has_front_matter_with_a_name_and_a_description(self):
        skills = [d for d in os.listdir(SKILLS) if os.path.isdir(os.path.join(SKILLS, d))]
        self.assertGreaterEqual(len(skills), 5)
        for skill in skills:
            with self.subTest(skill=skill):
                text = read(os.path.join(SKILLS, skill, 'SKILL.md'))
                front = re.match(r'---\n(.*?)\n---\n', text, re.S)
                self.assertTrue(front, 'SKILL.md must start with front matter')
                self.assertRegex(front.group(1), r'(?m)^name:\s*' + re.escape(skill) + r'\s*$')
                self.assertRegex(front.group(1), r'(?m)^description:\s*\S')

    def test_the_skills_name_the_scaffold_script_that_exists(self):
        self.assertTrue(os.path.isfile(os.path.join(support.ROOT, 'scripts', 'scaffold.py')))
        for skill in ('fact-model', 'drools-rules-project', 'drools-decision-model-project', 'drools-ruleflow-project'):
            self.assertIn('scaffold.py', read(os.path.join(SKILLS, skill, 'SKILL.md')), skill)


class Naming(unittest.TestCase):
    def test_no_template_file_uses_the_old_bpmn2_extension(self):
        self.assertEqual([], [f for f in files(support.ROOT) if f.endswith('.bpmn2') and '/.git/' not in f])

    def test_no_vendor_names_appear_in_any_template_skill_or_script(self):
        hits = []
        for base in (TEMPLATES, SKILLS, os.path.join(support.ROOT, 'scripts'), os.path.join(support.ROOT, 'tools')):
            for f in text_files(base):
                if VENDOR.search(read(f)):
                    hits.append(f)
        self.assertEqual([], hits)

    def test_the_old_package_root_is_gone(self):
        hits = [f for f in text_files(support.ROOT) if '/.git/' not in f and '/tests/' not in f and 'com.corestory' in read(f)]
        self.assertEqual([], hits)


class Dependencies(unittest.TestCase):
    """Each project gets its versions from a bill of materials, and exactly one logging binding."""

    def pom(self, project):
        return read(os.path.join(project, 'pom.xml'))

    def test_every_pom_imports_a_bom(self):
        for project in projects():
            with self.subTest(project=os.path.relpath(project, TEMPLATES)):
                self.assertRegex(self.pom(project), r'-bom</artifactId>\s*<version>[^<]+</version>\s*<type>pom</type>\s*<scope>import</scope>')

    def test_runtime_projects_import_the_kie_boms_not_loose_versions(self):
        for project in projects():
            rel = os.path.relpath(project, TEMPLATES)
            if rel.startswith('fact-model'):
                continue
            with self.subTest(project=rel):
                pom = self.pom(project)
                self.assertIn('{{kieVersion}}', pom)
                self.assertRegex(pom, r'drools-bom|kogito-bom|kogito-quarkus-bom|kogito-spring-boot-bom')

    def test_the_fact_model_depends_on_no_engine(self):
        pom = re.sub(r'<!--.*?-->', '', self.pom(os.path.join(TEMPLATES, 'fact-model', 'jar')), flags=re.S)
        artifacts = re.findall(r'<artifactId>([^<]+)</artifactId>', pom)
        for artifact in artifacts:
            for forbidden in ('drools', 'kie', 'kogito', 'quarkus', 'spring'):
                self.assertNotIn(forbidden, artifact, 'a fact model is a plain jar: %s' % artifact)

    def test_no_binding_is_in_compile_scope(self):
        for project in projects():
            with self.subTest(project=os.path.relpath(project, TEMPLATES)):
                pom = re.sub(r'<!--.*?-->', '', self.pom(project), flags=re.S)
                for dep in re.findall(r'<dependency>.*?</dependency>', pom, flags=re.S):
                    if re.search(r'slf4j-simple|logback-classic|slf4j-jboss-logmanager|log4j-slf4j', dep):
                        self.assertRegex(dep, r'<scope>(test|runtime)</scope>|<exclusion>', dep)

    def test_embedded_projects_log_with_slf4j_simple_in_test_scope_only(self):
        for kind in ('rules', 'decision-model', 'ruleflow'):
            pom = re.sub(r'<!--.*?-->', '', self.pom(os.path.join(TEMPLATES, kind, 'embedded')), flags=re.S)
            dep = re.search(r'<dependency>(?:(?!</dependency>).)*slf4j-simple.*?</dependency>', pom, re.S)
            self.assertTrue(dep, kind + ': slf4j-simple missing')
            self.assertIn('<scope>test</scope>', dep.group(0), kind)

    def test_spring_boot_projects_keep_a_single_binding_guarded_by_the_enforcer(self):
        for kind in ('rules', 'decision-model', 'ruleflow'):
            with self.subTest(kind=kind):
                pom = self.pom(os.path.join(TEMPLATES, kind, 'spring-boot'))
                self.assertIn('maven-enforcer-plugin', pom)
                self.assertIn('bannedDependencies', pom)


class Placeholders(unittest.TestCase):
    KNOWN = {'name', 'title', 'groupId', 'package', 'packagePath', 'version', 'kieVersion', 'quarkusVersion', 'springBootVersion',
             'adaptorsVersion', 'junitVersion', 'slf4jVersion', 'compilerPluginVersion', 'surefirePluginVersion', 'dmnNamespace',
             'kind', 'kindLabel', 'runtimeLabel'}

    def test_every_placeholder_in_every_template_is_one_the_scaffold_fills(self):
        unknown = {}
        pattern = re.compile(r'\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}')
        for f in files(TEMPLATES):
            candidates = [os.path.relpath(f, TEMPLATES)]
            if not f.endswith(BINARY):
                candidates.append(read(f))
            for text in candidates:
                for key in pattern.findall(text):
                    if key not in self.KNOWN:
                        unknown.setdefault(key, []).append(f)
        self.assertEqual({}, unknown)


if __name__ == '__main__':
    unittest.main()
