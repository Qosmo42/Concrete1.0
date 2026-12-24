# -*- coding: utf-8 -*-
import io, re, json, collections

p = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\data\plants.js'
src = io.open(p, encoding='utf-8').read()

# 逐行解析单行植物对象
pat = re.compile(r'\{\s*id:\s*"([^"]+)",\s*name:\s*"([^"]*)",\s*en:\s*"([^"]*)",\s*season:\s*"([^"]*)",\s*type:\s*"([^"]*)",\s*days:\s*([\d.]+),\s*growMin:\s*([\d.]+),\s*(?:challenge:\s*"([^"]*)",\s*)?desc:\s*"([^"]*)",')
rows = []
for line in src.split('\n'):
    line = line.strip()
    if not line.startswith('{ id: "'):
        continue
    m = pat.match(line)
    if not m:
        rows.append({'raw': line[:120], 'parse': 'FAIL'})
        continue
    rows.append({
        'id': m.group(1), 'name': m.group(2), 'en': m.group(3),
        'season': m.group(4), 'type': m.group(5),
        'days': float(m.group(6)), 'growMin': float(m.group(7)),
        'challenge': m.group(8) or '', 'desc': m.group(9),
    })

print('parsed', len(rows), 'failed', sum(1 for r in rows if r.get('parse')))
fails = [r for r in rows if r.get('parse')]
for f in fails[:10]:
    print('FAIL:', f['raw'])

desc_counter = collections.Counter(r['desc'] for r in rows if r.get('desc'))
en_counter = collections.Counter(r['en'] for r in rows if r.get('en'))
name_counter = collections.Counter(r['name'] for r in rows if r.get('name'))

print('\n== 空字段 ==')
for r in rows:
    if r.get('parse'): continue
    miss = [k for k in ('name', 'en', 'desc') if not r.get(k, '').strip()]
    if miss:
        print(r['id'], miss)

print('\n== 重复 desc ==')
for d, c in desc_counter.items():
    if c > 1:
        ids = [r['id'] for r in rows if r.get('desc') == d]
        print(c, '|', d[:60], '|', ids)

print('\n== 重复 en ==')
for d, c in en_counter.items():
    if c > 1:
        ids = [r['id'] for r in rows if r.get('en') == d]
        print(c, '|', d, '|', ids)

print('\n== 重复 name ==')
for d, c in name_counter.items():
    if c > 1:
        ids = [r['id'] for r in rows if r.get('name') == d]
        print(c, '|', d, '|', ids)

print('\n== desc 过短 (<8 字) ==')
for r in rows:
    if r.get('parse'): continue
    if len(r['desc']) < 8:
        print(r['id'], r['name'], '|', r['desc'])

print('\n== desc 里的可疑词 ==')
sus = ['TODO', '待补', '测试', '占位', 'xxx', 'XXX', '？', '??', 'undefined', 'null']
for r in rows:
    if r.get('parse'): continue
    for w in sus:
        if w in r['desc'] or w in r['en'] or w in r['name']:
            print(r['id'], r['name'], '|', w, '|', r['desc'][:50])

print('\n== season/type vs 名称/描述 可能不符 ==')
for r in rows:
    if r.get('parse'): continue
    n, d = r['name'], r['desc']
    if r['type'] == 'flower' and ('树' in n):
        print('type=flower 名称带树:', r['id'], n)
    if r['type'] == 'tree' and ('花' in n and '树' not in n and '菇' not in n and '草' not in n):
        print('type=tree 名称带花无树:', r['id'], n)

print('\n== challenge 标签统计 ==')
for k, v in collections.Counter(r.get('challenge', '') for r in rows if not r.get('parse')).items():
    print(repr(k), v)

json.dump(rows, io.open(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_plants_dump.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('\ndumped')
