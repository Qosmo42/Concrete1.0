import json, os, shutil, pathlib

base = pathlib.Path(os.environ['APPDATA']) / 'YanTuTomato' / 'data'
cur_path = base / 'store.json'
bak_path = base / 'backup' / 'store-2026-11-15.json'
audit_path = pathlib.Path(r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\real-store-before-repair.json')

with open(cur_path, encoding='utf-8') as f:
    cur = json.load(f)
with open(bak_path, encoding='utf-8') as f:
    bak = json.load(f)

# 只回滚截图中被演示数据覆盖的花园与主题；任务、专注记录等保留当前真实数据。
shutil.copy2(cur_path, audit_path)
cur['garden'] = bak.get('garden', cur.get('garden'))
cur.setdefault('settings', {}).setdefault('app', {})['theme'] = bake = bak.get('settings', {}).get('app', {}).get('theme', 'auto')
bak_ui = bak.get('settings', {}).get('ui', {})
cur['settings'].setdefault('ui', {})['gardenTab'] = bak_ui.get('gardenTab') or 'flower'
with open(cur_path, 'w', encoding='utf-8') as f:
    json.dump(cur, f, ensure_ascii=False)

print('theme', cur['settings']['app']['theme'])
print('garden collection', len(cur['garden'].get('collection', [])), 'decor', len(cur['garden'].get('decor', [])))
print('tasks', len(cur.get('tasks', [])), 'sessions', len(cur.get('sessions', [])))
