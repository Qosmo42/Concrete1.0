#!/usr/bin/env python3
"""重建所有 skill 的记忆索引。幂等，可反复跑。
用法: python _shared/rebuild.py
"""
import os, re, json, glob

BASE = os.path.dirname(os.path.abspath(__file__))
SKILLS = os.path.dirname(BASE)
KEEP = 50

def parse_fm(text):
    m = re.match(r"^---\s*\n(.*?)\n---", text, re.S)
    if not m:
        return {}
    body = m.group(1)
    d = {}
    for line in body.split("\n"):
        mm = re.match(r"^([a-z_]+):\s*(.*)$", line)
        if mm:
            d[mm.group(1)] = mm.group(2).strip().strip('"')
    has_corr = bool(re.search(r"^corrections:\s*$", body, re.M)) or \
               bool(re.search(r"^corrections:\s*\[[^\]]", body, re.M))
    d["_has_corrections"] = has_corr
    return d

def main():
    total = 0
    for skill_dir in [SKILLS]:
        runs_dir = os.path.join(skill_dir, "memory", "runs")
        if not os.path.isdir(runs_dir):
            continue
        files = sorted(glob.glob(os.path.join(runs_dir, "*.md")))
        rows = []
        for fp in files:
            try:
                with open(fp, encoding="utf-8") as f:
                    fm = parse_fm(f.read())
            except Exception:
                continue
            if not fm.get("run"):
                continue
            rows.append({
                "run": fm.get("run", ""),
                "skill": fm.get("skill", os.path.basename(skill_dir)),
                "topic": fm.get("topic", ""),
                "verdict": fm.get("verdict", ""),
                "confidence": fm.get("confidence", ""),
                "outcome": fm.get("outcome", "unknown"),
                "has_corrections": fm.get("_has_corrections", False),
                "_file": os.path.basename(fp),
            })

        # 裁剪：保留最近 KEEP 条 + 所有有 corrections 的
        if len(rows) > KEEP:
            keep = rows[-KEEP:]
            protected = [r for r in rows[:-KEEP] if r["has_corrections"]]
            drop = [r for r in rows[:-KEEP] if not r["has_corrections"]]
            for r in drop:
                try:
                    os.remove(os.path.join(runs_dir, r["_file"]))
                except Exception:
                    pass
            rows = protected + keep

        for r in rows:
            r.pop("_file", None)
        out = os.path.join(skill_dir, "memory", "index.json")
        with open(out, "w", encoding="utf-8") as f:
            json.dump(rows, f, ensure_ascii=False, indent=1)
        total += len(rows)
        print("%-24s %d runs" % (os.path.basename(skill_dir), len(rows)))
    print("total", total)

if __name__ == "__main__":
    main()
