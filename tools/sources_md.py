"""Write SOURCES.md from SOURCES.jsonl, cleaned for reading, with where each image appears in the film."""
import json, re
from pathlib import Path
USED = {
 'pit1871': 'title; collision; RARITY → SYSTEM (1:38–1:48)', 'pit1872': 'title; tower; end card', 'whims': 'title; staircase MINE; tower',
 'wash1888': 'title; DE BEERS 1888; tower', 'uncut': 'iris at 0:12; tower crown', 'dbcm1902': 'the document (0:19–0:25)',
 'routes': 'the rush map (0:09–0:12)', 'moppes1': 'SUPPLY CONTROLLED (0:48–0:53); tower', 'moppes2': 'staircase STOCKPILE; tower',
 'moppes3': 'A DIAMOND IS FOREVER strip; tower', 'cutter48': 'staircase CUT; tower', 'bride47': '1947 / Frances Gerety (0:53–0:59)',
 'wed47a': '1947 / four words (0:59–1:05); wedding strips', 'wed47b': 'wedding strips; KEPT / CHERISHED', 'wed47c': 'wedding strips; KEPT / CHERISHED',
 'wed47d': 'wedding strips', 'wed47e': 'wedding strips; collision (DESIRE)', 'jackson': 'wedding strips',
 'nylon': 'TODAY queues (1:57–2:06)', 'cigs': 'TODAY queues', 'ap1944': 'TODAY queues', 'ball1920': 'TODAY queues', 'phones': 'TODAY queues'}
def clean_date(d):
    m = re.match(r'between (\d{4}) and (\d{4})', d or '')
    return f'{m[1]}–{m[2]}' if m else (d or 'undated').split(' ')[0]
rows = ['# Sources', '', 'Every image in the film, with its licence and where it appears. The machine-readable record is `SOURCES.jsonl`;',
        '`tools/fetch_sources.py` downloads the same files again. "Rendition" is the file actually used (several are Wikimedia\'s',
        'pre-rendered 1920 px versions, because originals were rate-limited during production).', '',
        '| # | Name | What it is | Author / collection | Date | Licence | Source page | Rendition | In the film |', '|---|---|---|---|---|---|---|---|---|']
for i, l in enumerate(open('SOURCES.jsonl'), 1):
    r = json.loads(l)
    title = re.sub(r'^File:', '', r['title']); title = re.sub(r'\.(jpg|png|tif)$', '', title, flags=re.I)
    cred = (r.get('credit') or '').replace('Unknown authorUnknown author', 'unknown author').rstrip('.')
    rows.append(f"| {i} | {r['name']} | {title} | {cred} | {clean_date(r.get('date'))} | {r['license']} | {r['page']} | {r.get('rendition','')} | {USED.get(r['name'],'')} |")
rows += ['', 'Dates on Commons for the Oak Ridge photographs (2012–2014) are upload dates; the photographs are from 1944–1947, as their',
         'titles and the on-screen tags say. The 1920 baseball-queue photograph is the Library of Congress reference copy (3c04986v);',
         'its Commons file name has a typo ("Aseball").', '',
         'Not shown: the 1947 "A Diamond Is Forever" advertisement itself (copyright status uncertain); its four words are set as type.',
         'No company logo appears in the film; the 1902 share certificate is a public-domain historical document.']
Path('SOURCES.md').write_text('\n'.join(rows) + '\n'); print('wrote SOURCES.md', i, 'items')
