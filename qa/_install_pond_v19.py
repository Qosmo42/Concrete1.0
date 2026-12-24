import os, shutil, hashlib
from PIL import Image

src = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景\62_草塘_圆圈_v19a.png'
out = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus\scene_pond.webp'
bak = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus\scene_pond.v109-20261205.webp'
if not os.path.exists(bak):
    shutil.copy2(out, bak)
im = Image.open(src).convert('RGB').resize((1920, 1080), Image.LANCZOS)
im.save(out, 'WEBP', quality=92, method=6)
b = open(out, 'rb').read()
print('bytes', len(b), 'sha', hashlib.sha256(b).hexdigest()[:16].upper(), 'size', im.size)
