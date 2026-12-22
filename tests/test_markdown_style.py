import os
import tempfile
import unittest

import support
from support import captured, read, write

checker = support.load('check_markdown_under_test', 'scripts/check-markdown.py')


def header(prefix='images/', title='A page'):
    return (
        '# <img src="%srules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;%s\n\n'
        '<p align="center">\n'
        '  <a href="https://kie.apache.org/"><img src="%skie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;\n'
        '  <a href="https://kie.apache.org/docs/components/drools/"><img src="%sdrools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;\n'
        '  <a href="https://kogito.kie.org/"><img src="%skogito-logo.svg" alt="Kogito" height="44"></a>\n'
        '</p>\n\n---\n' % (prefix, title, prefix, prefix, prefix))


class Fixture(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp()
        for name in ('rules-ninja.svg', 'kie.png', 'drools-logo.svg', 'kogito-logo.svg'):
            write(os.path.join(self.root, 'docs', 'images', name), 'x')

    def page(self, relative, text):
        return write(os.path.join(self.root, relative), text)

    def run_check(self):
        with captured() as (out, err):
            code = checker.main(['check-markdown.py', self.root])
        return code, out.getvalue(), err.getvalue()


class Conforming(Fixture):
    def test_a_page_with_the_standard_header_passes(self):
        self.page('README.md', header('docs/images/') + '\n> Intro.\n')
        self.page('docs/guide.md', header('images/') + '\nBody\n')
        code, out, _ = self.run_check()
        self.assertEqual(0, code)
        self.assertIn('2 files conform', out)

    def test_skill_files_with_front_matter_are_left_alone(self):
        self.page('skills/x/SKILL.md', '---\nname: x\ndescription: y\n---\n\n# Plain title\n')
        self.page('README.md', header('docs/images/'))
        code, out, _ = self.run_check()
        self.assertEqual(0, code)
        self.assertIn('1 files conform', out)

    def test_template_files_and_build_output_are_left_alone(self):
        self.page('docs/templates/readme.template.md', '# {{title}}\n')
        self.page('target/generated/README.md', 'no header at all')
        self.page('README.md', header('docs/images/'))
        self.assertEqual(0, self.run_check()[0])

    def test_templates_need_not_contain_the_images_the_scaffold_copies_in_later(self):
        self.page('templates/rules/embedded/README.md', header('docs/images/', '{{title}}'))
        self.assertEqual(0, self.run_check()[0])


class Violations(Fixture):
    def failing(self, text, relative='README.md'):
        self.page(relative, text)
        code, out, _ = self.run_check()
        self.assertEqual(1, code, out)
        return out

    def test_a_plain_title_is_rejected(self):
        self.assertIn('title line must be exactly', self.failing('# Just a title\n'))

    def test_the_old_centred_four_logo_block_is_rejected(self):
        self.assertIn('first line', self.failing('<p align="center">\n  <img src="docs/images/rules-ninja.svg">\n</p>\n\n# Title\n'))

    def test_the_icon_must_be_56px_and_vertically_centred_on_the_title(self):
        bad = header('docs/images/').replace('height="56" align="absmiddle"', 'height="64" align="middle"')
        self.assertIn('title line must be exactly', self.failing(bad))

    def test_the_title_text_is_required(self):
        bad = header('docs/images/').replace('&nbsp;A page', '&nbsp;')
        self.assertIn('title line must be exactly', self.failing(bad))

    def test_the_logo_order_is_kie_then_drools_then_kogito(self):
        h = header('docs/images/')
        lines = h.split('\n')
        i = [n for n, l in enumerate(lines) if 'kie.png' in l][0]
        j = [n for n, l in enumerate(lines) if 'drools-logo' in l][0]
        lines[i], lines[j] = lines[j].replace('&nbsp;&nbsp;', '') + '&nbsp;&nbsp;', lines[i].replace('&nbsp;&nbsp;', '') + '&nbsp;&nbsp;'
        self.assertIn('logos', self.failing('\n'.join(lines)))

    def test_a_logo_without_its_link_is_rejected(self):
        bad = header('docs/images/').replace('<a href="https://kogito.kie.org/">', '').replace('</a>\n</p>', '\n</p>')
        self.assertIn('logos', self.failing(bad))

    def test_the_logos_must_be_followed_by_the_separator(self):
        bad = header('docs/images/').replace('\n---\n', '\n\n')
        self.assertIn('separator', self.failing(bad))

    def test_a_missing_image_is_reported_by_name(self):
        os.remove(os.path.join(self.root, 'docs', 'images', 'kie.png'))
        out = self.failing(header('docs/images/'))
        self.assertIn('image not found: docs/images/kie.png', out)

    def test_a_wrong_relative_path_is_reported(self):
        out = self.failing(header('images/'), 'docs/deeper/page.md')
        self.assertIn('image not found', out)

    def test_every_problem_is_listed_with_its_file(self):
        self.page('a.md', '# no icon\n')
        self.page('b.md', '# no icon either\n')
        code, out, err = self.run_check()
        self.assertEqual(1, code)
        self.assertIn('a.md', out)
        self.assertIn('b.md', out)
        self.assertIn('2 problem(s)', err)


class RealRepositories(unittest.TestCase):
    def test_this_repository_follows_its_own_standard(self):
        with captured() as (out, _):
            self.assertEqual(0, checker.main(['check-markdown.py', support.ROOT]), out.getvalue())

    def test_the_sibling_repositories_follow_it_too_when_they_are_next_to_this_one(self):
        for sibling in ('kie-drools-demos', 'kie-drools-engine-adaptors'):
            path = os.path.join(support.ROOT, '..', sibling)
            if not os.path.isdir(path):
                self.skipTest(sibling + ' is not checked out next to this repository')
            with captured() as (out, _):
                self.assertEqual(0, checker.main(['check-markdown.py', path]), sibling + '\n' + out.getvalue())

    def test_the_three_copies_of_the_checker_are_identical(self):
        mine = read(os.path.join(support.ROOT, 'scripts', 'check-markdown.py'))
        for sibling in ('kie-drools-demos', 'kie-drools-engine-adaptors'):
            other = os.path.join(support.ROOT, '..', sibling, 'scripts', 'check-markdown.py')
            if os.path.isfile(other):
                self.assertEqual(mine, read(other), sibling)

    def test_the_standard_template_passes_when_its_placeholders_are_filled_in(self):
        template = read(os.path.join(support.ROOT, 'docs', 'templates', 'readme.template.md'))
        page = template.replace('{{imagesPath}}', 'docs/images/').replace('{{title}}', 'Filled in')
        root = tempfile.mkdtemp()
        for name in ('rules-ninja.svg', 'kie.png', 'drools-logo.svg', 'kogito-logo.svg'):
            write(os.path.join(root, 'docs', 'images', name), 'x')
        write(os.path.join(root, 'README.md'), page)
        with captured() as (out, _):
            self.assertEqual(0, checker.main(['check-markdown.py', root]), out.getvalue())


if __name__ == '__main__':
    unittest.main()
