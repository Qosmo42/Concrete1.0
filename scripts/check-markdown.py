#!/usr/bin/env python3
"""Check that every Markdown file follows the standard Rules Ninja page header.

Usage: check-markdown.py [directory]      (default: the repository this script is in)

The header is the first thing on every README and document:

    # <img src="PATH/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Title

    <p align="center">
      <a href="https://kie.apache.org/"><img src="PATH/kie.png" alt="KIE" height="44"></a>&nbsp;&nbsp;
      <a href="https://kie.apache.org/docs/components/drools/"><img src="PATH/drools-logo.svg" alt="Drools" height="44"></a>&nbsp;&nbsp;
      <a href="https://kogito.kie.org/"><img src="PATH/kogito-logo.svg" alt="Kogito" height="44"></a>
    </p>

    ---

Left alone: files that start with YAML front matter (the SKILL.md files Claude loads), files named *.template.md,
and build output.  Images are checked to exist, except in templates/ where the scaffold copies them into the new project.
Exit status 0 when every file conforms, 1 otherwise.  Python 3 standard library only.
"""
import os
import re
import sys

ROOT = os.path.realpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
SKIP_DIRS = ('target', '.git', 'node_modules', '__pycache__')
LOGOS = [('kie.png', 'KIE', 'https://kie.apache.org/'),
         ('drools-logo.svg', 'Drools', 'https://kie.apache.org/docs/components/drools/'),
         ('kogito-logo.svg', 'Kogito', 'https://kogito.kie.org/')]
TITLE = re.compile(r'<img src="(?P<prefix>[^"]*?)rules-ninja\.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;(?P<title>\S[^\n]*)')


def expected_logo_block(prefix):
    lines = ['<p align="center">']
    for i, (file, alt, url) in enumerate(LOGOS):
        tail = '&nbsp;&nbsp;' if i < len(LOGOS) - 1 else ''
        lines.append('  <a href="%s"><img src="%s%s" alt="%s" height="44"></a>%s' % (url, prefix, file, alt, tail))
    lines.append('</p>')
    return lines


def problems(path, text, check_images=True):
    """Everything wrong with the header of one file, as a list of sentences (empty when it conforms)."""
    lines = text.split('\n')
    if not lines[0].startswith('# '):
        return ['the first line must be "# <Rules Ninja icon>&nbsp;Title"']
    m = TITLE.fullmatch(lines[0][2:])
    if not m:
        return ['the title line must be exactly: # <img src="PATH/rules-ninja.svg" alt="Rules Ninja" height="56" align="absmiddle">&nbsp;Title']
    prefix = m.group('prefix')
    found = []
    if lines[1] != '':
        found.append('line 2 must be blank')
    block = expected_logo_block(prefix)
    if lines[2:2 + len(block)] != block:
        found.append('lines 3-%d must be the centred, linked KIE, Drools and Kogito logos (44px) using the same image path as the icon' % (2 + len(block)))
    after = 2 + len(block)
    if lines[after:after + 2] != ['', '---']:
        found.append('the logos must be followed by a blank line and the separator "---"')
    if check_images:
        for name in ['rules-ninja.svg'] + [l[0] for l in LOGOS]:
            target = os.path.normpath(os.path.join(os.path.dirname(path), prefix + name))
            if not os.path.isfile(target):
                found.append('image not found: %s' % (prefix + name))
    return found


def markdown_files(base):
    for root, dirs, files in os.walk(base):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for f in sorted(files):
            if f.endswith('.md') and not f.endswith('.template.md'):
                yield os.path.join(root, f)


def main(argv):
    base = os.path.realpath(argv[1]) if len(argv) > 1 else ROOT
    bad = checked = 0
    for path in markdown_files(base):
        with open(path, encoding='utf-8') as fh:
            text = fh.read()
        if text.startswith('---\n'):          # front matter: a skill, loaded into Claude's context
            continue
        checked += 1
        in_templates = os.sep + 'templates' + os.sep in path.replace(base, '', 1) + os.sep
        for message in problems(path, text, check_images=not in_templates):
            print('%s: %s' % (os.path.relpath(path, base), message))
            bad += 1
    if bad:
        print('%d problem(s) in %d file(s) checked. The standard is in docs/markdown-style.md.' % (bad, checked), file=sys.stderr)
        return 1
    print('markdown style: %d files conform' % checked)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
