"""The library's one tool. Python 3 only; `index` also needs ffmpeg; `add` needs Blender and a checkout of shab-modeling too.

python3 tools/library.py add <id> <build folder of ./make.sh>   [--toolkit ../shab-modeling]
python3 tools/library.py index      rewrites what is made from the cards: index.json, llms.txt, sitemap.xml, a page per model, the gallery
python3 tools/library.py check      every rule of RULES.md
"""
import hashlib
import json
import re
import shutil
import struct
import subprocess
import sys
from html import escape
from pathlib import Path
from string import Template

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT/'models'
BASE = 'https://raw.githubusercontent.com/LordVersA/shab-models/main/'
SITE = 'https://lordversa.github.io/shab-models/'
TOOLKIT = 'https://github.com/LordVersA/shab-modeling'
ABOUT = ('Shab Models is a free library of 3D models with their motion, ready to download as GLB. '
         'Each one is built from code with Shab Modeling, an open toolkit for Blender that shapes, animates and checks every model.')
FILES = ('model.glb', 'model.json', 'recipe.py', 'hero.jpg', 'looks.jpg', 'form.jpg', 'motion.mp4')
OPTIONAL = ('brief.md',)
CATEGORIES = ('architecture', 'character', 'container', 'furniture', 'room', 'street')
WRITTEN = ('title', 'description', 'category', 'tags', 'status')     # by a person; `add` fills in the rest
SMALL = 800     # pixels, the picture in the list
LIMIT = 10_000_000     # bytes, each file
MARK = '<!-- gallery -->'


def glb(path):
    """The JSON part of a GLB."""
    b = path.read_bytes()
    if len(b) < 20 or b[:4] != b'glTF' or struct.unpack('<I', b[8:12])[0] != len(b) or b[16:20] != b'JSON':
        raise ValueError('not a whole .glb')
    return json.loads(b[20:20+struct.unpack('<I', b[12:16])[0]])


def facts(path):
    """What the file itself says about the model."""
    doc = glb(path)
    nodes, acc = doc['nodes'], doc['accessors']
    tris = [sum(acc[p['indices']]['count']//3 for p in m['primitives']) for m in doc['meshes']]
    skin = {}     # bone -> the meshes it moves: bones have no meaning outside the file
    for n in nodes:
        for j in doc['skins'][n['skin']]['joints'] if 'skin' in n else ():
            skin.setdefault(j, []).append(n['name'])
    clips = doc.get('animations', [])
    moving = {name for a in clips for c in a['channels'] for name in skin.get(c['target']['node'], [nodes[c['target']['node']]['name']])}
    return {
        'triangles': sum(tris[n['mesh']] for n in nodes if 'mesh' in n),
        'seconds': round(max((acc[s['input']]['max'][0] for a in clips for s in a['samplers']), default=0), 2),
        'moving': sorted(moving),
        'grips': sorted(n['name'] for n in nodes if 'mesh' not in n and 'grip' in n['name'].lower()),
        'materials': sorted(m['name'] for m in doc['materials']),
        'bytes': path.stat().st_size,
        'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
    }


def jpeg_size(path):
    b, i = path.read_bytes(), 2
    if b[:2] != b'\xff\xd8':
        raise ValueError('not a JPEG')
    while i < len(b):
        kind, long = b[i+1], struct.unpack('>H', b[i+2:i+4])[0]
        if 0xc0 <= kind <= 0xcf and kind not in (0xc4, 0xc8, 0xcc):
            return struct.unpack('>HH', b[i+5:i+9])[::-1]
        i += 2+long
    raise ValueError('no size in the JPEG')


def rows():
    return [json.loads((d/'model.json').read_text()) for d in sorted(MODELS.iterdir()) if d.is_dir()]


def index_text():
    models = [{**m, 'files': {f.name: f'models/{m["id"]}/{f.name}' for f in sorted((MODELS/m['id']).iterdir()) if f.name != '.DS_Store'}} for m in rows()]
    return json.dumps({'version': 1, 'base': BASE, 'models': models}, indent=1, ensure_ascii=False)+'\n'


def between(text, mark, new):
    """The text with everything between its two marks replaced."""
    before, _, after = text.split(mark)
    return before+mark+new+mark+after


def readme_text():
    cells = [f'<a href="{SITE}#{m["id"]}"><img src="models/{m["id"]}/hero.jpg" width="260" alt="{m["title"]}, free 3D model"></a><br>**[{m["title"]}](models/{m["id"]})**<br>'
             f'`{m["id"]}`, {m["triangles"]:,} triangles, {"moves %g s" % round(m["seconds"], 1) if m["seconds"] else "still"}' for m in rows()]
    lines = ['| | | |', '|:-:|:-:|:-:|'] + ['| '+' | '.join((cells[i:i+3]+['', ''])[:3])+' |' for i in range(0, len(cells), 3)]
    return between((ROOT/'README.md').read_text(), MARK, '\n\n'+'\n'.join(lines)+'\n\n')


def size_text(m):
    return ' x '.join(f'{m["size_m"][k]:g}' for k in ('width', 'depth', 'height'))+' m'


def schema(m):
    """The model in the words of schema.org."""
    home = f'{SITE}models/{m["id"]}/'
    return {'@type': '3DModel', '@id': f'{SITE}model/{m["id"]}/', 'url': f'{SITE}model/{m["id"]}/', 'name': m['title'], 'description': m['description'],
            'image': home+'hero.jpg', 'keywords': ', '.join(m['tags']), 'license': 'https://opensource.org/license/mit', 'isAccessibleForFree': True,
            'creator': {'@type': 'Person', 'name': m['author'], 'url': 'https://github.com/LordVersA'},
            'encoding': {'@type': 'MediaObject', 'contentUrl': home+'model.glb', 'encodingFormat': 'model/gltf-binary', 'contentSize': f'{m["bytes"]} B', 'sha256': m['sha256']}}


def script(data):
    return json.dumps({'@context': 'https://schema.org', **data}, ensure_ascii=False).replace('<', '\\u003c')


def page_text(m):
    facts = {'Size': size_text(m), 'Triangles': f'{m["triangles"]:,}', 'Motion': f'{m["seconds"]:g} s' if m['seconds'] else 'None',
             'Format': f'GLB, {round(m["bytes"]/1024)} KB', 'License': m['license']}
    if m['grips']:
        facts['Grips'] = ', '.join(m['grips'])
    if m['status'] == 'demo':
        facts['Status'] = 'Demo, made to test the toolkit'
    return Template((ROOT/'web/model.html').read_text()).substitute(
        id=m['id'], title=escape(m['title']), description=escape(m['description']), tags=escape(', '.join(m['tags'])), page=f'{SITE}model/{m["id"]}/',
        card=f'{SITE}models/{m["id"]}/model.json', image=f'{SITE}models/{m["id"]}/hero.jpg', data=script(schema(m)),
        facts=''.join(f'<dt class="opacity-70">{k}</dt><dd class="font-semibold">{escape(v)}</dd>' for k, v in facts.items()))


def tile(m, i):
    """In the page itself, so that it is there before any script and for who reads without one."""
    wide = 'lg:col-span-5' if m['status'] == 'approved' else 'lg:col-span-3'
    return (f'\n\t\t<a class="tile md:col-span-2 {wide}" href="model/{m["id"]}/" data-id="{m["id"]}" title="{escape(m["description"])}"><span class="case">'
            f'<img src="model/{m["id"]}/small.jpg" width="{SMALL}" height="{SMALL}" alt="{escape(m["title"])}, 3D model"{" loading=lazy" if i > 2 else ""}>'
            f'<span class="plinth"><b>{escape(m["title"])}</b><small>{"Moves, %g seconds" % round(m["seconds"], 1) if m["seconds"] else "Stands still"}</small></span></span></a>')


def home_text():
    tiles = ''.join(tile(m, i) for i, m in enumerate(sorted(rows(), key=lambda m: m['status'])))
    data = {'@type': 'CollectionPage', 'name': 'Shab Models', 'url': SITE, 'description': ABOUT, 'license': 'https://opensource.org/license/mit',
            'isBasedOn': {'@type': 'SoftwareSourceCode', 'name': 'Shab Modeling', 'codeRepository': TOOLKIT, 'programmingLanguage': 'Python'},
            'mainEntity': {'@type': 'ItemList', 'itemListElement': [{'@type': 'ListItem', 'position': i, 'item': schema(m)} for i, m in enumerate(rows(), 1)]}}
    text = between((ROOT/'index.html').read_text(), '<!-- models -->', tiles)
    return between(text, '<!-- data -->', f'<script type="application/ld+json">{script(data)}</script>')


def llms_text():
    models = '\n'.join(f'- [{m["title"]}]({SITE}model/{m["id"]}/): {m["description"]} {size_text(m)}, {m["triangles"]:,} triangles. GLB: {SITE}models/{m["id"]}/model.glb' for m in rows())
    return f"""# Shab Models

> {ABOUT}

To find a model, read index.json: one entry per model with id, title, description, category, tags, size_m (metres), triangles, seconds (length of its motion, 0 for none), moving (parts that move), grips (empties where a hand goes), repaintable (materials that can be recoloured), sha256 and files. Put `base` before a path in `files` to download it. No key and no sign-in are needed. The license is MIT.

The models are in metres, stand on the floor at 0, face +Z, and need no other files.

## Search

- [index.json]({BASE}index.json): every model in one file
- [Web page]({SITE}): search and 3D view. {SITE}?q=curtain opens a search, {SITE}#old_door opens one model

## Models

{models}

## Make new ones

- [Shab Modeling]({TOOLKIT}): the open Blender Python toolkit that builds, animates and checks these models
- [Rules for every model](https://github.com/LordVersA/shab-models/blob/main/RULES.md): what each folder holds and how to add one
"""


def sitemap_text():
    pages = [SITE]+[f'{SITE}model/{m["id"]}/' for m in rows()]
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+''.join(f'<url><loc>{p}</loc></url>\n' for p in pages)+'</urlset>\n'


def made():
    """Every file this tool writes from the cards: path and text."""
    return {'index.json': index_text(), 'README.md': readme_text(), 'index.html': home_text(), 'llms.txt': llms_text(), 'sitemap.xml': sitemap_text(),
            **{f'model/{m["id"]}/index.html': page_text(m) for m in rows()}}


def small(name):
    """The hero picture for the list, a tenth of the bytes."""
    src, out = MODELS/name/'hero.jpg', ROOT/f'model/{name}/small.jpg'
    if not out.exists() or out.stat().st_mtime < src.stat().st_mtime:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vf', f'scale={SMALL}:-1:flags=lanczos', '-q:v', '4', out], check=True)


def index():
    bad = list(faults())     # ids become paths and links: nothing is written from a card that breaks a rule
    if bad:
        sys.exit('\n'.join(bad))
    files = made()
    for old in (ROOT/'model').glob('*'):
        if not (MODELS/old.name).is_dir():
            shutil.rmtree(old)
    for path, text in files.items():
        (ROOT/path).parent.mkdir(parents=True, exist_ok=True)
        (ROOT/path).write_text(text)
    for m in rows():
        small(m['id'])


def add(name, build, toolkit):
    build, toolkit, home = Path(build).resolve(), Path(toolkit).resolve(), MODELS/name
    recipe = build.parent.name
    home.mkdir(parents=True, exist_ok=True)
    ours = not (toolkit/f'examples/{recipe}.py').exists()     # the recipe lives here; only the toolkit's own examples are copied
    if ours and (recipe != name or not (home/'recipe.py').exists()):
        sys.exit(f'missing: {MODELS/recipe}/recipe.py, or the build is of another model')
    motion = build/'review/motion.mp4'
    for src, file in ((build/'asset.glb', 'model.glb'), (toolkit/f'examples/{recipe}.py', 'recipe.py'), (build/'review/looks.jpg', 'looks.jpg'),
                      (build/'review/form.jpg', 'form.jpg'), (toolkit/f'briefs/{recipe}.md', 'brief.md'), (motion, 'motion.mp4')):
        if src.exists():
            shutil.copyfile(src, home/file)
        elif file not in ('brief.md', 'motion.mp4') and not (ours and file == 'recipe.py'):
            sys.exit(f'missing: {src}')
    subprocess.run(['blender', '-b', '--factory-startup', '--python-exit-code', '1', '-P', toolkit/'hero.py', '--', home/'model.glb', home],
                   check=True, stdout=subprocess.DEVNULL)
    card = home/'model.json'
    old = json.loads(card.read_text()) if card.exists() else {}
    width, depth, height = (round(v, 3) for v in json.loads((build/'report.json').read_text())['dimensions_m'])
    surfaces = next(iter(json.loads((toolkit/'shab_modeling/styles.json').read_text()).values()))
    f = facts(home/'model.glb')
    out = {'id': name, **{k: old.get(k, [] if k == 'tags' else '') for k in WRITTEN}, 'size_m': {'width': width, 'depth': depth, 'height': height}, **f,
           'repaintable': [m for m in f['materials'] if m in surfaces], 'recipe': f'models/{name}/recipe.py' if ours else f'examples/{recipe}.py', 'license': 'MIT', 'author': 'LordVersA'}
    card.write_text(json.dumps(out, indent=2, ensure_ascii=False)+'\n')
    print(f'{name}: now write {", ".join(k for k in WRITTEN if not out[k]) or "nothing"} in {card}')


def faults():
    for home in sorted(MODELS.iterdir()):
        if home.name == '.DS_Store':
            continue
        say = lambda text: f'{home.name}: {text}'
        if not home.is_dir() or not re.fullmatch(r'[a-z][a-z0-9_]*', home.name):
            yield say('a model is a folder named with a-z, 0-9 and _')
            continue
        have = {f.name for f in home.iterdir()}-{'.DS_Store'}
        missing = set(FILES)-have
        if have-set(FILES)-set(OPTIONAL):
            yield say(f'files that do not belong: {sorted(have-set(FILES)-set(OPTIONAL))}')
        if missing:
            yield say(f'missing {sorted(missing)}')
            continue
        for f in have:
            if not 0 < (home/f).stat().st_size <= LIMIT:
                yield say(f'{f} is empty or over {LIMIT//10**6} MB')
        try:
            m, f, doc = json.loads((home/'model.json').read_text()), facts(home/'model.glb'), glb(home/'model.glb')
            sizes = {p: jpeg_size(home/p) for p in ('hero.jpg', 'looks.jpg', 'form.jpg')}
        except (ValueError, KeyError) as e:
            yield say(f'cannot be read: {e!r}')
            continue
        if m.get('id') != home.name:
            yield say('id is not the folder name')
        for k, v in f.items():
            if m.get(k) != v:
                yield say(f'model.json says {k} = {m.get(k)}, the file says {v}')
        if any(x.get('uri') for x in [*doc.get('buffers', []), *doc.get('images', [])]):
            yield say('model.glb needs other files')
        if any(re.search(r'[\s\[\].:/]', n['name']) for n in doc['nodes']):
            yield say('node names with spaces or any of [].:/')
        if not m.get('title') or not 40 <= len(m.get('description', '')) <= 400:
            yield say('needs a title and a description of 40 to 400 characters')
        if m.get('category') not in CATEGORIES:
            yield say(f'category is one of {", ".join(CATEGORIES)}')
        if len(m.get('tags', [])) < 5 or any(t != t.lower().strip() or not t.isascii() for t in m['tags']):
            yield say('needs five tags or more, lower case, in English')
        if m.get('status') not in ('approved', 'demo'):
            yield say('status is approved or demo')
        if not all(m.get('size_m', {}).get(k, 0) > 0 for k in ('width', 'depth', 'height')) or not m.get('license') or not m.get('author'):
            yield say('needs size_m, license and author')
        if sizes['hero.jpg'] != (2048, 2048):
            yield say(f'hero.jpg is {sizes["hero.jpg"]}, not 2048 x 2048')
        if (home/'motion.mp4').read_bytes()[4:8] != b'ftyp':
            yield say('motion.mp4 is not an MP4')
        if 'def build(' not in (home/'recipe.py').read_text():
            yield say('recipe.py has no build()')


def check():
    bad = list(faults())
    if not bad:
        files = made()
        old = [p for p, text in files.items() if not (ROOT/p).exists() or (ROOT/p).read_text() != text]
        have, want = {str(p.relative_to(ROOT)) for p in (ROOT/'model').glob('*/*')}, {p for p in files if p.startswith('model/')} | {f'model/{m["id"]}/small.jpg' for m in rows()}
        old += sorted((have ^ want)-set(old))
        bad = [f'old, run python3 tools/library.py index: {p}' for p in old]
    if bad:
        sys.exit('\n'.join(bad))
    print(f'{len(rows())} models, all rules hold')


if __name__ == '__main__':
    command, *rest = sys.argv[1:] or ['']
    toolkit = ROOT.parent/'shab-modeling'
    if '--toolkit' in rest:
        at = rest.index('--toolkit')
        toolkit = rest[at+1]
        del rest[at:at+2]
    if command == 'add' and len(rest) == 2:
        add(*rest, toolkit)
    elif command in ('index', 'check') and not rest:
        {'index': index, 'check': check}[command]()
    else:
        sys.exit(__doc__)
