# -*- coding: utf-8 -*-
"""探索性数据分析：产出报告 §4 引用的全部统计量与表格数据。

输出：
  results/eda.json         机器可读的汇总
  results/tables/*.csv     报告中的表格（便于复现与核对）
  results/figures/*.json   图表数据（由 report/build_report.py 直接绘制矢量图）
"""
from __future__ import annotations

import csv
import json
import statistics
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cfpb_triage import config, validate
from cfpb_triage.data_access import load_sample, save_splits, split_records
from cfpb_triage.preprocess import clean


def pct(x: float) -> float:
    return round(100 * x, 2)


def quantiles(values, qs=(0.1, 0.25, 0.5, 0.75, 0.9, 0.99)):
    if not values:
        return {}
    s = sorted(values)
    return {f"p{int(q*100)}": s[min(len(s) - 1, int(q * len(s)))] for q in qs}


def main() -> int:
    config.RESULTS.mkdir(parents=True, exist_ok=True)
    (config.RESULTS / "tables").mkdir(parents=True, exist_ok=True)
    (config.FIGURES).mkdir(parents=True, exist_ok=True)

    rows = load_sample()
    buckets = split_records(rows)
    save_splits(buckets)

    tr, dev, te = buckets["train"], buckets["dev"], buckets["test"]
    print(f"样本 {len(rows)} | train {len(tr)} | dev {len(dev)} | test {len(te)}")

    def dist(rs, key="product"):
        c = Counter(c.product if key == "product" else c.issue for c in rs)
        n = sum(c.values()) or 1
        return {k: v / n for k, v in c.items()}, c

    prod_all, prod_all_n = dist(rows)
    prod_tr, _ = dist(tr)
    prod_te, _ = dist(te)
    issue_all, issue_n = dist(rows, "issue")
    issue_tr, _ = dist(tr, "issue")
    issue_te, _ = dist(te, "issue")

    # 月度体量（样本内）
    monthly = Counter(c.year_month for c in rows)
    monthly_by_split = defaultdict(Counter)
    for name, rs in buckets.items():
        for c in rs:
            monthly_by_split[name][c.year_month] += 1

    lens = [len(c.narrative) for c in rows]
    placeholder = sum(1 for c in rows if "XXXX" in c.narrative.upper() or "XX/XX" in c.narrative)
    short = sum(1 for n in lens if n < 80)

    # 重复：完全一致叙述（清洗后全文；截断 400 字符会夸大重复率）
    dup = Counter(clean(c.narrative) for c in rows)
    dup_rows = sum(v for v in dup.values() if v > 1)
    dup_groups = sum(1 for v in dup.values() if v > 1)

    # 标签质量：原始 issue 取值个数与未映射比例
    raw_issue = Counter(c.issue_raw for c in rows)
    unmapped_issue = sum(1 for c in rows if c.issue == "other_issue")
    raw_product = Counter(c.product_raw for c in rows)

    miss = {
        "state": sum(1 for c in rows if not c.state) / len(rows),
        "company": sum(1 for c in rows if not c.company) / len(rows),
    }
    # 从原始 CSV 补 tags / consent / timely 的缺失率
    import gzip
    extra_missing = Counter()
    extra_total = 0
    with gzip.open(config.SAMPLE, "rt", encoding="utf-8", newline="") as f:
        for r in csv.DictReader(f):
            extra_total += 1
            for k in ("tags", "consent", "timely_response", "company_response", "submitted_via"):
                if not (r.get(k) or "").strip():
                    extra_missing[k] += 1
    for k, v in extra_missing.items():
        miss[k] = v / max(1, extra_total)

    checks = validate.run_all(rows, buckets)
    for name, status, detail in checks:
        print(f"  [{status}] {name}: {detail}")

    # ---- 表格：产品类别 × 划分
    table_prod = []
    for lb, share in sorted(prod_all.items(), key=lambda kv: -kv[1]):
        table_prod.append({
            "label": lb, "zh": config.PRODUCT_LABELS_ZH.get(lb, lb),
            "n": prod_all_n[lb], "share": pct(share),
            "train_share": pct(prod_tr.get(lb, 0)),
            "test_share": pct(prod_te.get(lb, 0)),
            "test_n": int(round(prod_te.get(lb, 0) * len(te))),
        })
    with open(config.RESULTS / "tables" / "product_distribution.csv", "w",
              encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(table_prod[0]))
        w.writeheader()
        w.writerows(table_prod)

    # ---- 表格：问题类别
    table_issue = [{
        "label": lb, "zh": config.ISSUE_LABELS_ZH.get(lb, lb), "n": issue_n[lb],
        "share": pct(share), "test_share": pct(issue_te.get(lb, 0)),
    } for lb, share in sorted(issue_all.items(), key=lambda kv: -kv[1])]
    with open(config.RESULTS / "tables" / "issue_distribution.csv", "w",
              encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(table_issue[0]))
        w.writeheader()
        w.writerows(table_issue)

    # ---- 图表数据：月度体量（按划分着色）
    months = sorted(monthly)
    fig_monthly = {
        "months": months,
        "train": [monthly_by_split["train"].get(m, 0) for m in months],
        "dev": [monthly_by_split["dev"].get(m, 0) for m in months],
        "test": [monthly_by_split["test"].get(m, 0) for m in months],
    }
    # ---- 图表数据：产品占比 train vs test
    order = [t["label"] for t in table_prod]
    fig_prod = {"labels": [config.PRODUCT_LABELS_ZH.get(l, l) for l in order],
                "train": [prod_tr.get(l, 0) for l in order],
                "test": [prod_te.get(l, 0) for l in order]}
    # ---- 图表数据：叙述长度分布（分箱）
    bins = [0, 200, 500, 1000, 2000, 4000, 8000, 10 ** 9]
    hist = [0] * (len(bins) - 1)
    for n in lens:
        for i in range(len(bins) - 1):
            if bins[i] <= n < bins[i + 1]:
                hist[i] += 1
                break
    fig_len = {"edges": bins, "counts": hist}

    eda = {
        "n_total": len(rows), "n_train": len(tr), "n_dev": len(dev), "n_test": len(te),
        "date_range": [min(c.date for c in rows), max(c.date for c in rows)],
        "product_share": {k: pct(v) for k, v in prod_all.items()},
        "issue_share": {k: pct(v) for k, v in issue_all.items()},
        "n_raw_products": len(raw_product),
        "raw_product_labels": dict(raw_product),
        "n_raw_issues": len(raw_issue),
        "unmapped_issue_share": pct(unmapped_issue / len(rows)),
        "narrative_len": {"mean": round(statistics.mean(lens), 1),
                          "median": statistics.median(lens), **quantiles(lens)},
        "placeholder_share": pct(placeholder / len(rows)),
        "short_narrative_share": pct(short / len(rows)),
        "duplicate_rows": dup_rows, "duplicate_groups": dup_groups,
        "duplicate_share": pct(dup_rows / len(rows)),
        "missing": {k: pct(v) for k, v in miss.items()},
        "checks": [{"name": n, "status": s, "detail": d} for n, s, d in checks],
        "fail_count": sum(1 for _, s, _ in checks if s == "FAIL"),
        "warn_count": sum(1 for _, s, _ in checks if s == "WARN"),
    }
    (config.RESULTS / "eda.json").write_text(json.dumps(eda, ensure_ascii=False, indent=2),
                                            encoding="utf-8")
    for name, payload in (("monthly_volume", fig_monthly), ("product_share", fig_prod),
                          ("narrative_len", fig_len)):
        (config.FIGURES / f"{name}.json").write_text(json.dumps(payload, ensure_ascii=False),
                                                    encoding="utf-8")

    print(f"叙述中位长度 {eda['narrative_len']['median']} 字符；重复 {dup_rows} 行；"
          f"未映射 issue {eda['unmapped_issue_share']}%")
    print(f"检查：FAIL={eda['fail_count']} WARN={eda['warn_count']}")
    return 1 if eda["fail_count"] else 0


if __name__ == "__main__":
    sys.exit(main())
