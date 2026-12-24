import os, numpy as np
from PIL import Image
from collections import Counter
root = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\plants.new"
n=0; tot=0; bad=[]; bots=[]; cxs=[]; exts=Counter()
for dp,_,fns in os.walk(root):
    for f in fns:
        n+=1; p=os.path.join(dp,f); tot+=os.path.getsize(p); exts[os.path.splitext(f)[1].lower()]+=1
        with Image.open(p) as im:
            if im.size!=(960,960): bad.append((p,im.size)); continue
            a=np.asarray(im.convert("RGBA").split()[-1])
        ys,xs=np.where(a>8)
        if len(ys):
            bots.append(ys.max()/960); cxs.append((xs.min()+xs.max())/2/960)
print("files",n,"MB",round(tot/1048576,1),dict(exts),"bad",len(bad))
b=np.array(bots); c=np.array(cxs)
print("bot p05/med/p95 %.3f/%.3f/%.3f"%(np.percentile(b,5),np.median(b),np.percentile(b,95)))
print("cx  p05/med/p95 %.3f/%.3f/%.3f"%(np.percentile(c,5),np.median(c),np.percentile(c,95)))
