"""Check package completeness, relative references, syntax and accidental local paths."""
import argparse
import ast
import hashlib
import json
from pathlib import Path
import re
import sys

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--public', action='store_true', help='检查独立导出的公开目录')
public = parser.parse_args().public
errors = []
required = ['install.sh', 'SKILL.md', 'README.md', 'LICENSE', 'agents/openai.yaml', 'scripts/setup.sh', 'scripts/setup.py', 'scripts/poetry.py', 'scripts/voice.py', 'scripts/render.py', 'references/dependencies.md', 'references/poem-validation.md', 'dependencies/handle-drawn-ancient-poems-illustrations/SKILL.md', 'dependencies/handle-drawn-ancient-poems-illustrations/references/child-enlightenment-visual-contract.md', 'dependencies/handle-drawn-ancient-poems-illustrations/source.json']
required += ['scripts/requirements.txt', 'scripts/pinyin/package.json', 'scripts/pinyin/pnpm-lock.yaml', 'scripts/pinyin/annotate.mjs', 'scripts/pinyin/readings.json']
required += ['assets/fonts/LXGWWenKai-Regular.ttf', 'assets/fonts/OFL.txt', 'assets/fonts/OpenMono-Regular.ttf', 'assets/fonts/OpenMono-OFL.txt']
required += ['scripts/baidu_poem.py', 'scripts/lettering.py', 'references/lettering.md', 'assets/lettering/profiles.json', 'assets/lettering/LICENSE', 'assets/lettering/style-preview.jpg']
required += [f'assets/lettering/F{i}-{suffix}' for i in range(41, 51) for suffix in ('master.jpg', 'anchor.png')]
music = json.loads((root/'assets/music/catalog.json').read_text())
required += ['scripts/music.py', 'scripts/sequence.py'] + ['assets/music/'+track['file'] for track in music['tracks']]
required += ['scripts/poem_library.py', 'dependencies/gushi_k12/manifest.json']
library = root / 'dependencies/gushi_k12'
if (library/'manifest.json').is_file():
    manifest = json.loads((library/'manifest.json').read_bytes())
    hashes = {item['name']: item['sha256'] for item in manifest['files']}
    expected = {'collections.json', 'poems.json', 'poems_highschool.json', 'poetTimelines.json'}
    if set(hashes) != expected or not all(re.fullmatch('[a-f0-9]{64}', h) for h in hashes.values()):
        errors.append('Invalid poem data manifest')
    if any((library/name).exists() for name in expected):
        for name in expected:
            path = library/name
            if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != hashes.get(name):
                errors.append('Missing or mismatched poem data: '+name)
for name in required:
    if not (root/name).is_file():
        errors.append('Missing '+name)
skill = (root/'SKILL.md').read_text()
if not re.match(r'^---\nname: living-poem\ndescription: .+\n---', skill):
    errors.append('Invalid skill frontmatter')
private_dirs = {'work', 'outputs', 'local', '__pycache__', 'node_modules', '.pnpm-store', '.venv', '.git'}
for path in root.rglob('*'):
    rel = path.relative_to(root)
    if public and (path.is_symlink() or private_dirs.intersection(rel.parts) or
                   'style-reference' in rel.parts or
                   (library in path.parents and path != library/'manifest.json') or
                   (path.name.startswith('.env') and rel.as_posix() != '.env.example') or
                   path.name in ('providers.json', 'runtime.json', 'AGENTS.local.md') or
                   path.suffix.lower() in ('.sqlite', '.sqlite3', '.db', '.key', '.pem', '.p12', '.pfx', '.zip', '.wav', '.mp4', '.log') or
                   (path.parent == root and path.suffix.lower() in ('.png', '.jpg', '.jpeg', '.webp', '.txt')) or
                   (path.suffix == '.mp3' and str(rel) not in required)):
        errors.append('Private or unexpected release file: '+str(rel))
        continue
    if not path.is_file() or private_dirs.intersection(rel.parts):
        continue
    if path.suffix in ('.md', '.json', '.yaml', '.py', '.sh', '.txt', '.mjs', '.example'):
        text = path.read_text()
        if public and re.search(r'-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|\b(?:sk-[\w-]{20,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|AKIA[A-Z0-9]{16})|^[ \t]*[A-Z0-9_]*(?:API_KEY|TOKEN|SECRET|PASSWORD)[ \t]*=[ \t]*\S+', text, re.M):
            errors.append('Possible secret in '+str(rel))
        personal_path = '/' + r'Users/[^/\s]+/|' + '/' + r'home/[^/\s]+/'
        if re.search(personal_path, text):
            errors.append('Personal absolute path: '+str(path.relative_to(root)))
        if path.suffix == '.py':
            ast.parse(text)
        if path.suffix == '.json':
            json.loads(text)
        if path.suffix == '.md':
            for target in re.findall(r'\]\(([^)]+)\)', text):
                if '://' not in target and not target.startswith('#') and not (path.parent/target.split('#')[0]).exists():
                    errors.append(f'Broken reference {path.name}: {target}')
if errors:
    print('\n'.join(errors))
    sys.exit(1)
print('Package references, syntax, metadata and portability checks passed.')
