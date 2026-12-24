from PIL import Image
import os, glob, collections

FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
root = os.path.join(FF, r'app\assets\plants')
files = glob.glob(os.path.join(root, '**', '*.webp'), recursive=True)
rows = []
for p in files:
    try:
        im = Image.open(p).convert('RGBA')
    except Exception:
        continue
    bb = im.split()[-1].getbbox()
    if not bb:
        continue
    gap = im.height - bb[3]
    rows.append((gap, os.path.relpath(p, FF)))
c = collections.Counter(g for g, _ in rows)
print('files', len(rows))
for g, n in sorted(c.items()):
    if g > 8:
        print('gap', g, 'count', n)
print('top gaps')
for g, p in sorted(rows, reverse=True)[:12]:
    print(g, p)
