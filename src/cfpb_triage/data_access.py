# -*- coding: utf-8 -*-
"""数据访问与划分：读取 gz 样本、按日期划分、写出划分清单。

划分是"按时间固定"的（config 里的常量），不随机，因此不同机器上结果一致；
写出的 split 清单包含 complaint_id 与日期，便于复核。
"""
from __future__ import annotations

import csv
import gzip
import json
from pathlib import Path
from typing import Dict, Iterable, List, Sequence

from . import config
from .schema import Complaint, SchemaError, parse_record, split_of


def load_sample(path: Path | str | None = None) -> List[Complaint]:
    p = Path(path or config.SAMPLE)
    if not p.exists():
        raise FileNotFoundError(
            f"样本文件缺失：{p}\n请先运行：python scripts/make_sample.py --zip <complaints.csv.zip>"
        )
    out: List[Complaint] = []
    rejected = 0
    with gzip.open(p, "rt", encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            try:
                out.append(parse_record(row))
            except SchemaError:
                rejected += 1
    if rejected:
        print(f"[load_sample] 警告：{rejected} 行未通过模式校验，已拒绝")
    return out


def split_records(records: Iterable[Complaint]) -> Dict[str, List[Complaint]]:
    buckets: Dict[str, List[Complaint]] = {"train": [], "dev": [], "test": []}
    for c in records:
        s = split_of(c.date)
        if s:
            buckets[s].append(c)
    for k in buckets:
        buckets[k].sort(key=lambda c: (c.date, c.complaint_id))
    return buckets


def save_splits(buckets: Dict[str, List[Complaint]]) -> None:
    config.SPLITS.mkdir(parents=True, exist_ok=True)
    for name, rows in buckets.items():
        with gzip.open(config.SPLITS / f"{name}_ids.csv.gz", "wt", encoding="utf-8", newline="") as f:
            w = csv.writer(f)
            w.writerow(["complaint_id", "date_received", "product", "issue"])
            for c in rows:
                w.writerow([c.complaint_id, c.date, c.product, c.issue])
    meta = {
        "seed": config.SEED,
        "sample_p": config.SAMPLE_P,
        "windows": {
            "train": [config.TRAIN_START, config.TRAIN_END],
            "dev": [config.DEV_START, config.DEV_END],
            "test": [config.TEST_START, config.TEST_END],
        },
        "counts": {k: len(v) for k, v in buckets.items()},
    }
    (config.SPLITS / "split_meta.json").write_text(
        json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")


def label_counts(records: Sequence[Complaint], task: str = "product") -> Dict[str, int]:
    out: Dict[str, int] = {}
    for c in records:
        lb = c.product if task == "product" else c.issue
        out[lb] = out.get(lb, 0) + 1
    return dict(sorted(out.items(), key=lambda kv: -kv[1]))
