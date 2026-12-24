import os, hashlib
from PIL import Image
d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
src = os.path.join(d, '53_草塘_空地_合成_v8.png')
out = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus\scene_pond.webp'
bak = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus\scene_pond.v108-20261205.webp'
if not os.path.exists(bak):
    import shutil; shutil.copy2(out, bak)
im = Image.open(src).convert('RGB')
im.save(out, 'WEBP', quality=92, method=6)
b = open(out,'rb').read()
print('bytes', len(b), 'sha', hashlib.sha256(b).hexdigest()[:16].upper(), 'size', im.size)
