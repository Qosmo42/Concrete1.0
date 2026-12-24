import re, os
base = r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2"
hits = []
for dp, dns, fns in os.walk(os.path.join(base, "app")):
    dns[:] = [d for d in dns if d not in ("assets", "node_modules")]
    for f in fns:
        if f.endswith((".js", ".html", ".css")):
            p = os.path.join(dp, f)
            try:
                s = open(p, encoding="utf-8").read()
            except Exception:
                continue
            for m in re.finditer(r'.{0,40}\.png.{0,10}', s):
                if "plants" in m.group(0):
                    hits.append((p, m.group(0)))
print(len(hits))
for h in hits[:10]: print(h)
