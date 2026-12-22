# -*- coding: utf-8 -*-
"""数据校验：把"数据是否可用"变成可执行断言，而不是口头保证。

每个检查返回 (name, status, detail)，status ∈ {PASS, WARN, FAIL}。
run_all() 输出 JSON，供报告 §4 与 CI 使用；FAIL 会让 scripts/eda.py 以非零码退出。
"""
from __future__ import annotations

import re
from collections import Counter
from typing import Dict, List, Sequence, Tuple

from . import config
from .preprocess import clean
from .schema import Complaint

PLACEHOLDER_RE = re.compile(r"(X{2,}|\{\$|XX/XX/XX)", re.IGNORECASE)

Check = Tuple[str, str, str]


def _ok(cond: bool, warn_only: bool = False) -> str:
    if cond:
        return "PASS"
    return "WARN" if warn_only else "FAIL"


def check_ids_unique(rows: Sequence[Complaint]) -> Check:
    ids = Counter(c.complaint_id for c in rows)
    dups = sum(v - 1 for v in ids.values() if v > 1)
    return ("complaint_id 唯一性", _ok(dups == 0), f"重复 {dups} 条 / {len(rows)} 行")


def check_date_window(rows: Sequence[Complaint], start: str, end: str, name: str) -> Check:
    bad = [c for c in rows if not (start <= c.date <= end)]
    return (f"{name} 日期窗口 [{start}, {end}]", _ok(not bad),
            f"越界 {len(bad)} 条（示例：{bad[0].date if bad else '—'}）")


def check_label_coverage(rows: Sequence[Complaint], task: str = "product",
                         min_classes: int = 8) -> Check:
    """检查类别覆盖：报告类数与缺失类名，而不是把整张词表塞进表格单元格。"""
    labels = {c.product if task == "product" else c.issue for c in rows}
    expected = set(config.PRODUCT_MAP.values()) if task == "product" else set(config.ISSUE_MAP.values()) | {config.ISSUE_OTHER}
    missing = sorted(expected - labels)
    return (f"{task} 类别覆盖", _ok(len(labels) >= min_classes and not missing),
            f"{len(labels)} 类" + (f"，缺 {', '.join(missing)}" if missing else "，无缺失"))


def check_unmapped_products(raw_rows: Sequence[Dict[str, str]]) -> Check:
    known = config.PRODUCT_MAP
    unknown = Counter(r.get("product_raw", "") for r in raw_rows if r.get("product_raw") not in known)
    total = sum(unknown.values())
    return ("产品标签映射覆盖率", _ok(total == 0, warn_only=True),
            f"未映射 {total} 行" + (f"：{unknown.most_common(3)}" if unknown else ""))


def check_duplicate_narratives(rows: Sequence[Complaint]) -> Check:
    """完全重复率按"清洗后全文"统计：脱敏会把账户号差异抹掉，模板化投诉因此
    在文本上变得逐字相同——这正是需要量化的近重复，而不是数据错误。"""
    seen = Counter(clean(c.narrative) for c in rows if c.narrative)
    dup_groups = sum(1 for v in seen.values() if v > 1)
    dup_rows = sum(v for v in seen.values() if v > 1)
    share = dup_rows / max(1, len(rows))
    return ("叙述文本完全重复率", _ok(share < 0.30, warn_only=True),
            f"{dup_rows} 行重复（{share:.1%}），涉及 {dup_groups} 组，唯一文本 {len(seen)}")


def check_cross_split_duplicates(splits: Dict[str, List[Complaint]]) -> Check:
    def keys(rows):
        return {clean(c.narrative)[:400] for c in rows if len(c.narrative) > 80}
    tr, te = keys(splits["train"]), keys(splits["test"])
    overlap = len(tr & te)
    share = overlap / max(1, len(te))
    return ("跨划分重复叙述（泄漏风险）", _ok(share < 0.005, warn_only=True),
            f"train∩test = {overlap} 条（占测试集 {share:.2%}）")


def check_narrative_quality(rows: Sequence[Complaint]) -> Check:
    if not rows:
        return ("叙述质量", "FAIL", "空集合")
    lens = sorted(len(c.narrative) for c in rows)
    med = lens[len(lens) // 2]
    short = sum(1 for n in lens if n < 80)
    ph = sum(1 for c in rows if PLACEHOLDER_RE.search(c.narrative or ""))
    return ("叙述质量（长度/占位符）", _ok(med >= 200, warn_only=True),
            f"中位长度 {med} 字符，<80 字符 {short} 条（{short/len(rows):.1%}），含占位符 {ph/len(rows):.1%}")


def check_missingness(rows: Sequence[Complaint]) -> Check:
    n = len(rows) or 1
    state_missing = sum(1 for c in rows if not c.state) / n
    company_missing = sum(1 for c in rows if not c.company) / n
    return ("关键字段缺失率", _ok(state_missing < 0.10, warn_only=True),
            f"state {state_missing:.1%}，company {company_missing:.2%}")


def check_prior_drift(train: Sequence[Complaint], test: Sequence[Complaint]) -> Check:
    def dist(rows):
        c = Counter(x.product for x in rows)
        n = sum(c.values()) or 1
        return {k: v / n for k, v in c.items()}
    a, b = dist(train), dist(test)
    keys = set(a) | set(b)
    tvd = 0.5 * sum(abs(a.get(k, 0) - b.get(k, 0)) for k in keys)
    return ("训练/测试类别先验漂移", _ok(tvd < 0.40, warn_only=True),
            f"总变差距离 TVD = {tvd:.3f}（{max(keys, key=lambda k: abs(a.get(k,0)-b.get(k,0)))} 变化最大）")


def run_all(rows: Sequence[Complaint], splits: Dict[str, List[Complaint]],
            raw_rows: Sequence[Dict[str, str]] | None = None) -> List[Check]:
    checks: List[Check] = [
        check_ids_unique(rows),
        check_date_window(splits["train"], config.TRAIN_START, config.TRAIN_END, "train"),
        check_date_window(splits["dev"], config.DEV_START, config.DEV_END, "dev"),
        check_date_window(splits["test"], config.TEST_START, config.TEST_END, "test"),
        check_label_coverage(rows),
        check_duplicate_narratives(rows),
        check_cross_split_duplicates(splits),
        check_narrative_quality(rows),
        check_missingness(rows),
        check_prior_drift(splits["train"], splits["test"]),
    ]
    if raw_rows:
        checks.append(check_unmapped_products(raw_rows))
    return checks
