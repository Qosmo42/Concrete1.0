"""Compare lshort-zh-cn builds with Poppler, NumPy and Pillow."""
import csv
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from PIL import Image
import numpy as np

BASE = Path(__file__).resolve().parents[1] / 'build/lshort'
JOB = 'lshort-zh-cn'
ROOT = {k: BASE / k for k in ('xelatex', 'lualatex', 'retex')}
ROOT['retex'] /= 'build/retex/' + JOB
DPI = 96


def read(name):
    pdf = ROOT[name] / (JOB + '.pdf')
    aux = ROOT[name] / 'work' if name == 'retex' else ROOT[name]
    render = BASE / 'render' / name
    render.mkdir(parents=True, exist_ok=True)
    if '--reuse-render' not in sys.argv:
        subprocess.run(['pdftoppm', '-png', '-r', str(DPI), pdf, render / 'p'], check=True)
    text = subprocess.check_output(['pdftotext', '-enc', 'UTF-8', pdf, '-']).decode('utf8')
    pages = text.split('\f')
    if pages[-1] == '':
        pages.pop()
    labels = {}
    for line in (aux / (JOB + '.aux')).read_text().splitlines():
        if line.startswith(r'\newlabel{'):
            m = re.match(r'\\newlabel\{([^}]*)\}\{\{(.*?)\}\{([^}]*)\}', line)
            if not m:
                raise ValueError(line)
            labels[m[1]] = [m[2], m[3]]
    return {
        'pages': pages, 'labels': labels,
        'hash': hashlib.sha256(pdf.read_bytes()).hexdigest(),
        'files': {ext: hashlib.sha256((aux / (JOB+'.'+ext)).read_bytes()).hexdigest()
                  for ext in ('aux', 'toc', 'los', 'ind', 'idx')}
    }


def pixels(name, n):
    with Image.open(BASE / 'render' / name / ('p-%03d.png' % n)) as im:
        return np.array(im.convert('RGB'))


def clean(s):
    return ''.join(unicodedata.normalize('NFC', s).split())


def compare():
    data = {k: read(k) for k in ROOT}
    result = {'dpi': DPI, 'source': subprocess.check_output(
        ['git','-C',BASE/'upstream','rev-parse','HEAD'], text=True).strip()}
    for name, item in data.items():
        result[name] = {k:v for k,v in item.items() if k not in ('labels','pages')}
        result[name].update(pages=len(item['pages']), labels=len(item['labels']))
    ref = data['retex']
    rows = []
    for n, text in enumerate(ref['pages'], 1):
        r = pixels('retex', n)
        row = {'page': n}
        for key in ('xelatex','lualatex'):
            other = data[key]['pages']
            if len(other) != len(ref['pages']):
                raise ValueError('Different page counts: '+key)
            im = pixels(key, n)
            if r.shape != im.shape:
                raise ValueError('Page dimensions differ: '+str(n))
            delta = np.max(np.abs(r.astype(np.int16)-im),axis=2)
            row[key+'_text_equal'] = int(clean(text) == clean(other[n-1]))
            row[key+'_changed_pixels'] = int(np.count_nonzero(delta))
            row[key+'_changed_pct'] = round(100*np.count_nonzero(delta)/delta.size,6)
            row[key+'_max_channel_delta'] = int(delta.max())
        rows.append(row)
    for k in ('xelatex','lualatex'):
        labels = data[k]['labels']
        changes = {s:[labels.get(s),ref['labels'].get(s)] for s in sorted(labels.keys() | ref['labels'].keys())
                   if labels.get(s) != ref['labels'].get(s)}
        result[k].update(
            label_changes=changes,
            equal_text_pages=sum(r[k+'_text_equal'] for r in rows),
            equal_pixel_pages=sum(r[k+'_changed_pixels']==0 for r in rows),
            raw_text_equal=ref['pages']==data[k]['pages'],
            equal_files=[ext for ext,h in ref['files'].items() if h==data[k]['files'][ext]],
            highest_pixel_change=max(rows,key=lambda r:r[k+'_changed_pixels'])['page'])
    with (BASE/'pages.csv').open('w',newline='') as out:
        writer=csv.DictWriter(out,rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    (BASE/'comparison.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    for k in ('xelatex','lualatex'):
        print(k,{s:v for s,v in result[k].items() if s not in ('hash','files')})
    template = Path(__file__).with_name('compare.html')
    if template.exists():
        (BASE/'index.html').write_text(template.read_text().replace('/*DATA*/',json.dumps(rows))
            .replace('/*STATS*/',json.dumps(result).replace('<', r'\u003c')))


if __name__ == '__main__':
    compare()
