import os, glob, json

FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
from PIL import Image

root = os.path.join(FF, r'app\assets\plants')
out = {}
for p in glob.glob(os.path.join(root, '**', '*.webp'), recursive=True):
    try:
        im = Image.open(p).convert('RGBA')
    except Exception:
        continue
    bb = im.split()[-1].getbbox()
    if not bb:
        continue
    gap = im.height - bb[3]
    if gap > 6:
        rel = 'assets/plants/' + os.path.relpath(p, root).replace('\\', '/')
        out[rel] = round(gap / im.height, 4)

lines = [
    '// 立绘在 960×960 画布里的「底部透明留白」比例（只列的 > 6px 的）。',
    '// 不同阶段的素材留白不一样，直接按盒子底边摆放会让树根/花根悬空高低不一，',
    '// 专注模式按这张表把每张图往下补，让可见内容的底边落在同一条地面线上。',
    'export const ART_BOTTOM_GAP = {',
]
for k in sorted(out):
    lines.append('  %s: %s,' % (json.dumps(k, ensure_ascii=False), out[k]))
lines.append('};')
lines.append('')
lines.append('export function artBottomGap(src) {')
lines.append('  return ART_BOTTOM_GAP[src] || 0;')
lines.append('}')
open(os.path.join(FF, r'app\data\plant-art-gap.js'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
print('entries', len(out))
