# -*- coding: utf-8 -*-
"""从 CFPB 官方 zip 重建固定种子样本（阶段二流水线第 1 步）。

设计要点（与阶段一报告 §4.1 一致）：
  * 只对"有叙述文本"的行抛硬币，因此 p 是叙述行的抽样率，而非全库行级抽样率；
  * 种子固定 seed=20261015，抽样在单线程顺序读取中进行，可完全复现；
  * 输出保留建模所需字段，压缩为 gz 供仓库分发（约 8 MB）。
"""
from __future__ import annotations

import argparse
import csv
import gzip
import io
import random
import sys
import zipfile
from pathlib import Path

csv.field_size_limit(10 ** 8)

FIELDS = [
    "Complaint ID", "Date received", "Product", "Sub-product", "Issue",
    "Consumer complaint narrative", "Company", "State", "Tags",
    "Consumer consent provided?", "Submitted via", "Company response to consumer",
    "Timely response?", "Consumer disputed?",
]
OUT_FIELDS = [
    "complaint_id", "date_received", "product_raw", "sub_product", "issue_raw",
    "narrative", "company", "state", "tags", "consent", "submitted_via",
    "company_response", "timely_response", "consumer_disputed",
]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--zip", default=r"D:\下载\complaints.csv.zip")
    ap.add_argument("--p", type=float, default=0.010486)
    ap.add_argument("--seed", type=int, default=20261015)
    ap.add_argument("--out", default="data/sample/complaints_sample.csv.gz")
    args = ap.parse_args()

    rng = random.Random(args.seed)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    n_rows = n_with_narr = n_kept = 0
    with zipfile.ZipFile(args.zip) as zf:
        name = next(n for n in zf.namelist() if n.lower().endswith(".csv"))
        with zf.open(name) as raw:
            stream = io.TextIOWrapper(raw, encoding="utf-8", errors="replace", newline="")
            reader = csv.DictReader(stream)
            with gzip.open(out_path, "wt", encoding="utf-8", newline="") as fo:
                w = csv.DictWriter(fo, fieldnames=OUT_FIELDS)
                w.writeheader()
                for row in reader:
                    n_rows += 1
                    narr = (row.get("Consumer complaint narrative") or "").strip()
                    if not narr:
                        continue
                    n_with_narr += 1
                    if rng.random() > args.p:
                        continue
                    n_kept += 1
                    w.writerow({
                        "complaint_id": row.get("Complaint ID", ""),
                        "date_received": (row.get("Date received") or "")[:10],
                        "product_raw": row.get("Product", ""),
                        "sub_product": row.get("Sub-product", ""),
                        "issue_raw": row.get("Issue", ""),
                        "narrative": narr,
                        "company": row.get("Company", ""),
                        "state": row.get("State", ""),
                        "tags": row.get("Tags", ""),
                        "consent": row.get("Consumer consent provided?", ""),
                        "submitted_via": row.get("Submitted via", ""),
                        "company_response": row.get("Company response to consumer", ""),
                        "timely_response": row.get("Timely response?", ""),
                        "consumer_disputed": row.get("Consumer disputed?", ""),
                    })
                    if n_kept % 5000 == 0:
                        print(f"  kept={n_kept} rows={n_rows}", flush=True)

    print(f"全库行数={n_rows} 有叙述={n_with_narr} 抽样保留={n_kept}")
    print(f"写入 {out_path} ({out_path.stat().st_size/1e6:.1f} MB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
