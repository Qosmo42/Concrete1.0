# -*- coding: utf-8 -*-
"""数据模式：Complaint 数据类、标签归一、字段校验。

任何进入流水线的记录都必须先经过 `parse_record`；非法记录以明确异常拒绝，
而不是静默丢弃——这样数据质量检查才能报告"拒绝了多少行、为什么"。
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional

from . import config


class SchemaError(ValueError):
    """记录不满足数据模式（缺字段、非法日期、未知标签等）。"""


@dataclass(frozen=True)
class Complaint:
    complaint_id: str
    date: str                 # ISO YYYY-MM-DD
    product: str              # 归一后 11 类
    product_raw: str
    issue: str                # 归一后 8 类
    issue_raw: str
    narrative: str
    company: str = ""
    state: str = ""

    @property
    def year_month(self) -> str:
        return self.date[:7]


def normalize_product(raw: str) -> str:
    """官方产品名 -> 归一类；未知写法抛异常（由调用方决定丢弃或归 other）。"""
    key = (raw or "").strip()
    if key in config.PRODUCT_MAP:
        return config.PRODUCT_MAP[key]
    raise SchemaError(f"unknown product label: {raw!r}")


def normalize_issue(raw: str) -> str:
    key = (raw or "").strip()
    return config.ISSUE_MAP.get(key, config.ISSUE_OTHER)


def is_valid_date(s: str) -> bool:
    """严格 ISO 日期（YYYY-MM-DD）；拒绝 2024/05/01、20-01-01 等变体。"""
    if not isinstance(s, str) or len(s) < 10:
        return False
    if s[4] != "-" or s[7] != "-":
        return False
    y, m, d = s[:4], s[5:7], s[8:10]
    if not (y.isdigit() and m.isdigit() and d.isdigit()):
        return False
    year, month, day = int(y), int(m), int(d)
    if not (2000 <= year <= 2030):
        return False
    if not (1 <= month <= 12):
        return False
    return 1 <= day <= 31


def parse_record(row: Dict[str, str], strict_product: bool = True) -> Complaint:
    """把一行原始 CSV 字典转成 Complaint；不合规即抛 SchemaError。"""
    bad = [k for k in ("complaint_id", "date_received", "product_raw", "narrative")
           if k not in row]
    if bad:
        raise SchemaError(f"missing fields: {bad}")

    cid = (row.get("complaint_id") or "").strip()
    if not cid:
        raise SchemaError("empty complaint_id")

    date = (row.get("date_received") or "").strip()
    if not is_valid_date(date):
        raise SchemaError(f"invalid date: {date!r}")

    try:
        product = normalize_product(row.get("product_raw", ""))
    except SchemaError:
        if strict_product:
            raise
        product = "other"

    narr = (row.get("narrative") or "").strip()
    if len(narr) > config.MAX_NARRATIVE_CHARS:
        narr = narr[: config.MAX_NARRATIVE_CHARS]

    return Complaint(
        complaint_id=cid,
        date=date[:10],
        product=product,
        product_raw=(row.get("product_raw") or "").strip(),
        issue=normalize_issue(row.get("issue_raw", "")),
        issue_raw=(row.get("issue_raw") or "").strip(),
        narrative=narr,
        company=(row.get("company") or "").strip(),
        state=(row.get("state") or "").strip(),
    )


def label_of(c: Complaint, task: str = "product") -> str:
    """任务 -> 标签字段。task ∈ {product, issue}。"""
    if task == "product":
        return c.product
    if task == "issue":
        return c.issue
    raise ValueError(f"unknown task: {task}")


def split_of(date: str) -> Optional[str]:
    """按接收日期返回 train/dev/test；窗口外返回 None（不得进入任何划分）。"""
    if config.TRAIN_START <= date <= config.TRAIN_END:
        return "train"
    if config.DEV_START <= date <= config.DEV_END:
        return "dev"
    if config.TEST_START <= date <= config.TEST_END:
        return "test"
    return None
