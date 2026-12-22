# -*- coding: utf-8 -*-
"""Character inventory for a conspect text: which glyphs must be in the handwriting form.
Usage:  python char_inventory.py path\\to\\text.md [--json]

Reports: total chars, unique chars grouped by class with counts & code points, and which characters are
NOT covered by the default two-sided form (Cyrillic + digits + basic punctuation/signs + arrows + Latin).
Anything listed as "вне стандартного набора" must be added to the form (handwritten by the user) or
replaced in the text before layout - never silently skipped.
"""
import sys, unicodedata, collections, json

BASE_CYR_LOWER = "абвгдеёжзийклмнопрстуфхцчшщъыьэюя"
BASE_CYR_UPPER = BASE_CYR_LOWER.upper()
DIGITS = "0123456789"
BASE_PUNCT = ".,;:!?…-–—()«»\"'/+=[]±°*%№"
ARROWS = "→←↑↓"
LATIN = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
GREEK = set(chr(c) for c in range(0x0370, 0x0400))
MATH_EXTRA = set("∑∏∫√∞≈≠≤≥×÷∂∇∈∉⊂⊃∪∩∀∃∅") | GREEK
DEFAULT_COVERED = set(BASE_CYR_LOWER + BASE_CYR_UPPER + DIGITS + BASE_PUNCT + ARROWS + LATIN)

def classify(ch):
    if ch in BASE_CYR_LOWER: return "строчная кириллица"
    if ch in BASE_CYR_UPPER: return "ЗАГЛАВНАЯ КИРИЛЛИЦА"
    if ch in DIGITS: return "цифры"
    if ch in LATIN: return "латиница"
    if ch in ARROWS: return "стрелки"
    if ch in GREEK: return "греческие буквы (вне стандартного набора)"
    if ch in MATH_EXTRA: return "мат. знаки (вне стандартного набора)"
    if ch in BASE_PUNCT: return "знаки/пунктуация"
    return "вне стандартного набора"

def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    if not args:
        print(__doc__); sys.exit(1)
    txt = open(args[0], encoding="utf-8").read()
    cnt = collections.Counter(ch for ch in txt if not ch.isspace())
    stats = collections.defaultdict(list)
    missing = []
    for ch, n in cnt.most_common():
        cls = classify(ch)
        if ch not in DEFAULT_COVERED: missing.append((ch, n, cls))
        stats[cls].append((ch, n))
    print("Файл: %s ; символов без пробелов: %d ; уникальных: %d" % (args[0], sum(cnt.values()), len(cnt)))
    for cls in ("строчная кириллица", "ЗАГЛАВНАЯ КИРИЛЛИЦА", "цифры", "латиница", "стрелки", "знаки/пунктуация"):
        if cls in stats:
            print("  %-22s %3d уник.: %s" % (cls, len(stats[cls]), "".join(ch for ch, n in stats[cls])))
    print("\nВне стандартного бланка (нужно добавить в бланк или заменить в тексте):")
    if not missing:
        print("  нет — текст полностью покрыт стандартным набором (кириллица, цифры, базовая пунктуация/знаки, стрелки, латиница).")
    else:
        for ch, n, cls in missing:
            try: name = unicodedata.name(ch)
            except ValueError: name = "?"
            print("  U+%04X  %-3s x%-4d  %-28s %s" % (ord(ch), repr(ch)[1:-1], n, cls, name))
    # латиница/цифры списком - чтобы сразу решить, нужен ли второй оборот бланка
    lat = "".join(ch for ch, n in stats.get("латиница", []))
    if lat:
        print("\nЛатиница в тексте (%d): %s" % (len(lat), lat))
    if "--json" in sys.argv:
        out = dict(file=args[0], total=sum(cnt.values()), unique=len(cnt),
                   missing=[dict(char=ch, count=n, cls=cls, codepoint="U+%04X" % ord(ch)) for ch, n, cls in missing],
                   classes={k: [dict(char=ch, count=n) for ch, n in v] for k, v in stats.items()})
        print("\n" + json.dumps(out, ensure_ascii=False))

if __name__ == "__main__":
    try: sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception: pass
    main()
