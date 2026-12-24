import os, urllib.request
from PIL import Image, ImageFilter, ImageDraw
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
urls = {'v12a': 'https://aka.doubaocdn.com/s/JLxEuThmt5', 'v12b': 'https://aka.doubaocdn.com/s/i0BAQ3e0sw'}
for k, u in urls.items():
    p = os.path.join(d, '55_草塘_土坑_%s.png' % k)
    if not os.path.exists(p):
        urllib.request.urlretrieve(u, p)
    im = Image.open(p).convert('RGB')
    a = np.asarray(im.resize((1920, 1080), Image.LANCZOS)).astype(np.float32)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    # 土色：红明显高于绿、绿高于蓝
    mask = (r - g > 12) & (g - b > 0) & (r > 70) & (r < 190)
    ys, xs = np.nonzero(mask)
    if len(xs) == 0:
        print(k, 'no dirt'); continue
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    print(k, 'dirt bbox', x0, x1, y0, y1, 'center %.0f,%.0f' % ((x0+x1)/2, (y0+y1)/2),
          'w %d (%.1f%%)' % (x1-x0, (x1-x0)/19.2), 'h %d (%.1f%%)' % (y1-y0, (y1-y0)/10.8))
