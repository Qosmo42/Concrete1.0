# -*- coding: utf-8 -*-
"""全库只读扫描：量化"有叙述 vs 无叙述"的分布差异（采样偏差证据）。

样本只保留有叙述的投诉，而叙述是消费者自愿公开的，因此样本代表的不是全库。
本脚本对官方 zip 做一次顺序扫描，按产品与年份统计叙述可得率，输出
results/coverage.json 与 results/tables/narrative_coverage.csv。

用法：python scripts/narrative_coverage.py --zip "D:\\下载\\complaints.csv.zip"
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import sys
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

csv.field_size_limit(10 ** 8)
ROOT = Path(__file__).resolve().parents[1]

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cfpb_triage.config import PRODUCT_MAP  # 单一事实来源：与流水线共用同一张映射表


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", default=r"D:\下载\complaints.csv.zip")
    ap.add_argument("--out", default="results/coverage.json")
    args = ap.parse_args()

    total = 0
    with_narr = 0
    by_product_total: Counter = Counter()
    by_product_narr: Counter = Counter()
    by_year_total: Counter = Counter()
    by_year_narr: Counter = Counter()
    unlabeled = Counter()

    with zipfile.ZipFile(args.zip) as zf:
        name = next(n for n in zf.namelist() if n.lower().endswith(".csv"))
        with zf.open(name) as raw:
            stream = io.TextIOWrapper(raw, encoding="utf-8", errors="replace", newline="")
            for row in csv.DictReader(stream):
                total += 1
                praw = row.get("Product", "")
                prod = PRODUCT_MAP.get(praw)
                if prod is None:
                    unlabeled[praw] += 1
                    prod = "other"
                year = (row.get("Date received") or "0000")[:4]
                has = bool((row.get("Consumer complaint narrative") or "").strip())
                by_product_total[prod] += 1
                by_year_total[year] += 1
                if has:
                    with_narr += 1
                    by_product_narr[prod] += 1
                    by_year_narr[year] += 1
                if total % 2_000_000 == 0:
                    print(f"  scanned {total:,}", flush=True)

    rows = []
    for prod in sorted(by_product_total, key=lambda p: -by_product_total[p]):
        t = by_product_total[prod]
        n = by_product_narr[prod]
        rows.append({"product": prod, "total": t, "with_narrative": n,
                     "narrative_rate": round(100 * n / t, 2) if t else 0.0})
    years = sorted(y for y in by_year_total if y.isdigit())
    year_rows = [{"year": y, "total": by_year_total[y], "with_narrative": by_year_narr[y],
                  "narrative_rate": round(100 * by_year_narr[y] / by_year_total[y], 2)}
                 for y in years]

    payload = {
        "total_rows": total,
        "rows_with_narrative": with_narr,
        "overall_narrative_rate": round(100 * with_narr / total, 2) if total else 0,
        "by_product": rows,
        "by_year": year_rows,
        "unmapped_product_labels": dict(unlabeled),
    }
    out = ROOT / args.out
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    tdir = out.parent / "tables"
    tdir.mkdir(parents=True, exist_ok=True)
    with open(tdir / "narrative_coverage.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["product", "total", "with_narrative", "narrative_rate"])
        w.writeheader()
        w.writerows(rows)

    print(f"全库 {total:,} 行，有叙述 {with_narr:,} 行（{payload['overall_narrative_rate']}%）")
    for r in rows:
        print(f"  {r['product']:18s} {r['total']:>10,}  {r['narrative_rate']:>5.2f}%")
    return 0


if __name__ == "__main__":
    sys.exit(main())
