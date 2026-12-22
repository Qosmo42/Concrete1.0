#!/usr/bin/env python3
"""Semantic version management for a Rules Ninja repository.  VERSION is the single source.

  version.py sync            write VERSION into every file that carries it
  version.py check           fail (exit 1) when any such file disagrees with VERSION
  version.py commit-bump     pre-commit hook step: patch +1 and sync, unless VERSION is already staged
  version.py minor           new feature: minor +1, patch reset to 0 (0.x only), then sync
  version.py release X.Y.Z   set an explicit version (the first production release is 1.0.0), then sync

Before the first production release the version is 0.MINOR.COMMIT: the third number counts commits.
Files that carry the version: see TARGETS below (Maven POMs, `<!-- version -->` markers in Markdown).
"""
import glob
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# (regex with two groups around the version, files); group 1 + version + group 2
TARGETS = [
    # the project's own version in a root POM
    (r'(<artifactId>(?:rules-demos|rules-engine-adaptors)</artifactId>\s*<version>)[^<]+(</version>)', ['pom.xml']),
    # modules that name a parent from this repository
    (r'(<parent>\s*<groupId>com\.rulesninja\.rules</groupId>\s*<artifactId>rules-demos[^<]*</artifactId>\s*<version>)[^<]+(</version>)', ['**/pom.xml']),
    # Claude Code plugin manifest
    (r'("version"\s*:\s*")[^"]+(")', ['.claude-plugin/plugin.json']),
    # Markdown markers
    (r'(<!-- version -->)[^<]*(<!-- /version -->)', ['**/*.md']),
]


def version():
    return open(os.path.join(ROOT, 'VERSION')).read().strip()


def files(patterns):
    seen = []
    for p in patterns:
        for f in glob.glob(os.path.join(ROOT, p), recursive=True):
            if '/target/' in f or '/.git/' in f or '/node_modules/' in f:
                continue
            if f not in seen:
                seen.append(f)
    return seen


def apply(write):
    v = version()
    stale = []
    for regex, patterns in TARGETS:
        for f in files(patterns):
            text = open(f, encoding='utf-8').read()
            new = re.sub(regex, lambda m: m.group(1) + v + m.group(2), text)
            if new != text:
                stale.append(os.path.relpath(f, ROOT))
                if write:
                    open(f, 'w', encoding='utf-8').write(new)
    return stale


def set_version(v):
    open(os.path.join(ROOT, 'VERSION'), 'w').write(v + '\n')


def parts():
    m = re.fullmatch(r'(\d+)\.(\d+)\.(\d+)', version())
    if not m:
        sys.exit('VERSION must be MAJOR.MINOR.PATCH, found: ' + version())
    return [int(x) for x in m.groups()]


def staged():
    out = subprocess.run(['git', 'diff', '--cached', '--name-only'], cwd=ROOT, capture_output=True, text=True).stdout
    return out.split()


def main(argv):
    cmd = argv[1] if len(argv) > 1 else ''
    if cmd == 'sync':
        print('synced: ' + (', '.join(apply(True)) or 'nothing to change'))
    elif cmd == 'check':
        stale = apply(False)
        if stale:
            sys.exit('version out of sync with VERSION (%s): %s\nrun: make version' % (version(), ', '.join(stale)))
        print('version %s consistent' % version())
    elif cmd == 'commit-bump':
        if 'VERSION' in staged():
            changed = apply(True)
        else:
            a, b, c = parts()
            set_version('%d.%d.%d' % (a, b, c + 1))
            changed = apply(True)
        subprocess.run(['git', 'add', 'VERSION'] + changed, cwd=ROOT, check=True)
        print('version is now ' + version())
    elif cmd == 'minor':
        a, b, c = parts()
        set_version('%d.%d.0' % (a, b + 1))
        print('synced: ' + (', '.join(apply(True)) or 'nothing'))
    elif cmd == 'release':
        if len(argv) < 3 or not re.fullmatch(r'\d+\.\d+\.\d+', argv[2]):
            sys.exit('usage: version.py release X.Y.Z')
        set_version(argv[2])
        print('synced: ' + (', '.join(apply(True)) or 'nothing'))
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main(sys.argv)
