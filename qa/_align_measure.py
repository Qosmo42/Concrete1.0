import os, numpy as np
from PIL import Image
OUT = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\focus"
for f in ["scene_meadow.webp","scene_pond.webp","scene_underwater.webp","scene_snow.webp"]:
    im = Image.open(os.path.join(OUT,f)).convert("RGB")
    a = np.asarray(im,dtype=np.float32)
    lum = 0.2126*a[:,:,0]+0.7152*a[:,:,1]+0.0722*a[:,:,2]
    H,W = lum.shape
    band = lum[:, int(W*0.40):int(W*0.60)].mean(axis=1)
    ys = np.arange(H)/H
    m = (ys>0.25)&(ys<0.85)
    peak = ys[m][np.argmax(band[m])]
    w = np.clip(band[m]-np.percentile(band[m],20),0,None)
    centroid = (ys[m]*w).sum()/w.sum()
    print("%-24s peak %.3f  centroid %.3f" % (f, peak, centroid))
