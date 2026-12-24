import os, hashlib
from PIL import Image

src = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景\62_草塘_圆圈_v19a.png'
outdir = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
FF = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2'
im = Image.open(src).convert('RGB').resize((1920, 1080), Image.LANCZOS)
SHIFT = 33
top = im.crop((0, 0, 1920, SHIFT)).transpose(Image.FLIP_TOP_BOTTOM)
new = Image.new('RGB', (1920, 1080))
new.paste(top, (0, 0))
new.paste(im, (0, SHIFT))
new.save(os.path.join(outdir, '64_草塘_圆圈_v19b.png'))
dst = os.path.join(FF, r'app\assets\focus\scene_pond.webp')
new.save(dst, 'WEBP', quality=92, method=6)
b = open(dst, 'rb').read()
print('shift', SHIFT, 'bytes', len(b), 'sha', hashlib.sha256(b).hexdigest()[:16].upper())
