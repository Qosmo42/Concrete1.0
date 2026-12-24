import io, os, urllib.request
from PIL import Image
import numpy as np

d = r'C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景'
urls = {
 'v3a': 'https://aka.doubaocdn.com/s/yEyN2wM3os',
 'v3b': 'https://aka.doubaocdn.com/s/936FLshqW3',
 'v4a': 'https://aka.doubaocdn.com/s/2V2pmtVlVq',
 'v4b': 'https://aka.doubaocdn.com/s/VBWVaxKV0U',
 'v5a': 'https://aka.doubaocdn.com/s/uoStbqAlMI',
 'v5b': 'https://aka.doubaocdn.com/s/oWPbI7vS3v',
}
os.makedirs(d, exist_ok=True)
for k, u in urls.items():
    p = os.path.join(d, '51_草塘_空地_%s.png' % k)
    if not os.path.exists(p):
        urllib.request.urlretrieve(u, p)
    im = Image.open(p).convert('RGB')
    a = np.asarray(im.resize((1920,1080))).astype(float)
    h, w, _ = a.shape
    # central region
    y0, y1 = int(h*0.40), int(h*0.75)
    band = a[y0:y1]
    # local smooth brightness
    from PIL import ImageFilter
    blur = np.asarray(im.resize((1920,1080)).filter(ImageFilter.GaussianBlur(40))).astype(float)[y0:y1]
    lum = band.mean(2); lb = blur.mean(2)
    diff = lum - lb
    # patch is typically darker & greener than blur baseline; take abs deviation > 6 in center
    mask = np.abs(diff) > 6
    ys, xs = np.nonzero(mask)
    if len(xs):
        # restrict to central half horizontally
        sel = (xs > w*0.25) & (xs < w*0.75)
        xs2, ys2 = xs[sel], ys[sel]
        if len(xs2):
            print(k, 'w=%d h=%d' % (im.size[0], im.size[1]), 'x', xs2.min(), xs2.max(), 'y', ys2.min()+y0, ys2.max()+y0,
                  'W=%.1f%%' % ((xs2.max()-xs2.min())/w*100), 'H=%.1f%%' % ((ys2.max()-ys2.min())/h*100))
        else:
            print(k, 'no center mask')
    else:
        print(k, 'no mask')
