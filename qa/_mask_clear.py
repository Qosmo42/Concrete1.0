import io, os
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

base_p = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus\scene_pond.backup-20261205.webp'
d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'

base = Image.open(base_p).convert('RGB').resize((1920,1080), Image.LANCZOS)
ba = np.asarray(base).astype(np.float32)

for k in ['v5a','v5b','v4b']:
    src = Image.open(os.path.join(d, '51_草塘_空地_%s.png'%k)).convert('RGB').resize((1920,1080), Image.LANCZOS)
    sa = np.asarray(src).astype(np.float32)
    diff = np.abs(sa-ba).mean(2)
    m = (diff > 8).astype(np.uint8)*255
    mi = Image.fromarray(m).filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(6))
    ma = np.asarray(mi)
    ys, xs = np.nonzero(ma > 60)
    sel = (xs>400)&(xs<1500)
    xs, ys = xs[sel], ys[sel]
    print(k, 'bbox x', xs.min(), xs.max(), 'y', ys.min(), ys.max(), 'W %.1f%%'%((xs.max()-xs.min())/19.2), 'H %.1f%%'%((ys.max()-ys.min())/10.8))
    mi.save(os.path.join(d, '52_mask_%s.png'%k))
    # preview composite marker: draw bbox
    pv = base.copy(); dr = ImageDraw.Draw(pv)
    dr.rectangle([xs.min(), ys.min(), xs.max(), ys.max()], outline=(255,0,0), width=4)
    pv.save(os.path.join(d, '52_bbox_%s.png'%k))
