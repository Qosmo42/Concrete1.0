# -*- coding: utf-8 -*-
import re
s = open(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\data\plants.js', encoding='utf-8').read()
vals = sorted(set(re.findall(r'challenge: "([^"]*)"', s)))
print(vals)
for name in ['幽灵菇', '地球日树', '星球守护者', '月饼树', '云月树', '冬日香料', '巧克力雪境', '霜愿树']:
    m = re.search(r'id: "special_' + name + r'".*?challenge: "([^"]*)"', s, re.S)
    print(name, '->', m.group(1) if m else 'MISSING')
