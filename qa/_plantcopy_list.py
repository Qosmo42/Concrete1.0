# -*- coding: utf-8 -*-
import io, json, math, collections

rows = json.load(io.open(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\_plants_dump.json', encoding='utf-8'))
BUDGET = 180

print('== days / growMin 不一致（growMin/180 四舍五入 vs days） ==')
bad = []
for r in rows:
    calc = r['growMin'] / BUDGET
    if abs(round(calc, 1) - r['days']) > 0.51:
        bad.append((r['id'], r['days'], r['growMin'], round(calc, 2)))
for b in bad:
    print(b)
print('count', len(bad))

print('\n== growMin 分布 ==')
print(collections.Counter(r['growMin'] for r in rows))

print('\n== en 风格检查（首字母大写、长度） ==')
for r in rows:
    en = r['en']
    if en != en.strip() or '  ' in en:
        print('空格问题', r['id'], repr(en))
    if en and en[0].islower():
        print('小写开头', r['id'], en)

print('\n== desc 结尾标点 ==')
for r in rows:
    d = r['desc']
    if d and d[-1] not in '。！？…”':
        print('结尾异常', r['id'], repr(d[-10:]))

print('\n== desc 含数字/天数说明 ==')
for r in rows:
    if any(ch.isdigit() for ch in r['desc']):
        print(r['id'], '|', r['desc'])

print('\n== 全量清单 ==')
for r in rows:
    print('%s | %s | %s | %s/%s | %s -> %s' % (r['id'], r['name'], r['en'], r['season'], r['type'], r['growMin'], r['desc']))
