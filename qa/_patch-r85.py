from pathlib import Path

p = Path(r"C:\Users\divin\Doubao\chats\2026-11-08\new-chat-2\forest-focus-v2\qa\r85-stage-art-check.js")
s = p.read_text(encoding="utf-8")
pairs = [
    ("tabs.includes('tnt')", "tabs.includes('fairy')"),
    ('[data-season="tnt"]', '[data-season="fairy"]'),
    (".cat-chip.is-tnt", ".cat-chip.is-fairy"),
    ("'catalog-tnt-cards'", "'catalog-fairy-cards'"),
    ("'catalog-tnt-chip'", "'catalog-fairy-chip'"),
    ("p.season === 'tnt'", "p.season === 'fairy'"),
]
for a, b in pairs:
    print(a, "->", s.count(a))
    s = s.replace(a, b)
p.write_text(s, encoding="utf-8")
