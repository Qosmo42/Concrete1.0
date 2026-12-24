import json, sys
p = sys.argv[1]
o = json.load(open(p, encoding='utf-8'))
data = o.get('data', o)
for s in data.get('sheets', []):
    print('SHEET', s['name'], 'range', s.get('range'), 'rows', len(s['data']))
    print('columns', s['columns'])
    print('dtypes', s.get('dtypes'))
    for i, row in enumerate(s['data'][:6], 1):
        print(i, [str(v)[:40] if v is not None else None for v in row])
    print('...tail...')
    for i, row in enumerate(s['data'][-6:], len(s['data'])-5):
        print(i, [str(v)[:40] if v is not None else None for v in row])
