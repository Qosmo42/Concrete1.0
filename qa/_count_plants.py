import os, json
root = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\app\assets\plants"
from collections import Counter
sizes = Counter(); exts = Counter(); n=0; tot=0
for dp,_,fns in os.walk(root):
    for f in fns:
        if f.lower().endswith((".webp",".png")):
            n+=1; p=os.path.join(dp,f); tot+=os.path.getsize(p)
            exts[os.path.splitext(f)[1].lower()]+=1
print("files",n,"MB",round(tot/1048576,1), dict(exts))
