import numpy as np
from PIL import Image
fp = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\专注模式横版背景\极简版\C3c_海底蓝_光池上移.png"
im = Image.open(fp).convert("RGB")
W,H = im.size
a = np.asarray(im.convert("L"), dtype=np.float32)
strip = a[:, int(W*0.40):int(W*0.60)]
prof = strip.mean(axis=1)
lo, hi = int(H*0.15), int(H*0.90)
idx = lo + int(np.argmax(prof[lo:hi]))
thr = prof[idx]*0.9
ys = np.arange(lo,hi)[prof[lo:hi] >= thr]
ws = prof[ys]-thr+1
print("size %dx%d 峰值 %.3f 亮核 %.3f" % (W,H, idx/H, (ys*ws).sum()/ws.sum()/H))
for frac in (0.44,0.50,0.60,0.70,0.80):
    yy=int(H*frac)
    print("  亮度 %.2f @ %.2f" % (a[yy-20:yy+20, int(W*0.35):int(W*0.65)].mean(), frac))