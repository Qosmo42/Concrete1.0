import numpy as np
from PIL import Image
qa = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa"
files = [("meadow","r100-focus-1-meadow.png"),("pond","r100-focus-3-pond.png"),("underwater","r100-focus-4-underwater.png"),("snow","r100-focus-5-snow.png")]
for tag, fn in files:
    im = Image.open(qa + "\\" + fn).convert("RGB")
    W,H = im.size
    a = np.asarray(im.convert("L"), dtype=np.float32)
    strip = a[:, int(W*0.42):int(W*0.58)]
    prof = strip.mean(axis=1)
    # 只在中间 30%~85% 高度里找亮度峰，避免天空/底部文字
    lo, hi = int(H*0.30), int(H*0.86)
    idx = lo + int(np.argmax(prof[lo:hi]))
    # 亮区的加权中心（阈值取峰值 85%）
    thr = prof[idx]*0.85
    ys = np.arange(lo,hi)[prof[lo:hi] >= thr]
    ws = prof[ys]-thr+1
    cy = (ys*ws).sum()/ws.sum()
    print("%-11s 峰值 y=%.3f  亮区中心 y=%.3f  (W=%d H=%d)" % (tag, idx/H, cy/H, W, H))