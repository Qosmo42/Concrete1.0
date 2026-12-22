# -*- coding: utf-8 -*-
"""阶段四：把阶段三冻结的模型包成可调用的分诊服务。

设计约定（对应报告 §4、§5）：
  * 校验在推理之前：长度、字符集、控制字符、语言全部在进入特征层之前拦截，
    被拒绝的请求不消耗模型、也不写进业务日志的统计口径；
  * 三段式路由：auto（自动派单）/ review（人工复核，带建议标签）/
    escalate（无建议，转专家），两条门限由 dev 上的期望代价最小化选定；
  * 解释只用模型自身的线性权重（系数 × 特征值），不额外引入解释模型，
    这样"为什么这样判"与服务实际执行的决策完全一致；
  * 所有对外字段都有固定 schema，便于前端与集成测试断言。
"""
from __future__ import annotations

import hashlib
import json
import pickle
import re
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional, Sequence, Tuple

import numpy as np
from scipy import sparse as sp

from . import config
from .models import FeatureBank, SkClassifier

# ---------------------------------------------------------------- 校验常量
MIN_CHARS = 40               # 低于此长度的叙述没有可判别信息，直接拒绝
MAX_CHARS = 20000            # 与阶段二的截断上限一致，超出即拒绝（不静默截断）
MIN_TOKENS = 6               # 清洗后至少 6 个实词
MAX_CONTROL_RATIO = 0.01     # 控制字符占比上限（防二进制/粘贴乱码）
MIN_ASCII_LETTER_RATIO = 0.55  # 英文信件的字符集下限：低于此判为不支持的语言
SHORT_NARRATIVE = 80         # 低于此字符数即使置信度高也转人工（阶段三 §7 的结论）

QUEUE_BY_LABEL = {
    "credit_reporting": "征信争议队列",
    "debt_collection": "催收投诉队列",
    "credit_card": "信用卡账务队列",
    "deposit_account": "账户与支付队列",
    "money_transfer": "汇款与虚拟货币队列",
    "small_loan": "消费贷队列",
    "mortgage": "房贷队列",
    "student_loan": "学生贷队列",
    "auto_loan": "车贷队列",
    "other": "综合受理队列",
}

# 路由状态 -> 对外工位
DESK = {"auto": "自动派单", "review": "人工复核台", "escalate": "专家分诊台"}


class InputError(ValueError):
    """校验失败：带机器可读的错误码与字段名，供 API 返回 422。"""

    def __init__(self, code: str, message: str, field: str = "narrative",
                 status: int = 422) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.field = field
        self.status = status

    def as_dict(self) -> Dict[str, str]:
        return {"code": self.code, "message": self.message, "field": self.field}


@dataclass
class Decision:
    status: str            # auto / review / escalate
    desk: str
    label: Optional[str]
    confidence: float
    margin: float
    reasons: List[str]


def _control_ratio(text: str) -> float:
    if not text:
        return 0.0
    bad = sum(1 for ch in text if ord(ch) < 32 and ch not in "\n\t\r")
    return bad / len(text)


def _ascii_letter_ratio(text: str) -> float:
    letters = [ch for ch in text if ch.isalpha()]
    if not letters:
        return 0.0
    return sum(1 for ch in letters if ch.isascii()) / len(letters)



def decide(proba: np.ndarray, chars: int, labels: Sequence[str],
           tau_auto: float, tau_review: float) -> Decision:
    """三段式路由的唯一实现：冻结脚本在 dev 上扫门限时复用同一函数。"""
    order = np.argsort(-proba)
    k = int(order[0])
    label = labels[k]
    conf = float(proba[k])
    margin = float(proba[k] - proba[int(order[1])]) if len(order) > 1 else 1.0
    reasons: List[str] = []
    if conf < tau_review:
        status = "escalate"
        reasons.append(f"置信度 {conf:.2f} 低于弃权门限 {tau_review:.2f}，"
                       f"不给建议标签，转专家分诊")
    elif conf < tau_auto:
        status = "review"
        reasons.append(f"置信度 {conf:.2f} 在复核区间 "
                       f"[{tau_review:.2f}, {tau_auto:.2f})，建议标签随单转人工")
    elif label == "other":
        status = "review"
        reasons.append("最高票为“其他金融服务”，该出口类不自动派单")
    elif chars < SHORT_NARRATIVE:
        status = "review"
        reasons.append(f"叙述偏短（{chars} 字符），阶段三显示该长度段宏 F1 明显偏低")
    else:
        status = "auto"
        reasons.append(f"置信度 {conf:.2f} ≥ 自动门限 {tau_auto:.2f}，"
                       f"与次优类差距 {margin:.2f}")
    return Decision(status, DESK[status],
                    label if status != "escalate" else None, conf, margin, reasons)


class TriageService:
    """加载冻结工件并提供 triage / batch 接口。无状态，可多进程部署。"""

    def __init__(self, artifact: Path | str | None = None) -> None:
        p = Path(artifact or config.ARTIFACT)
        if not p.exists():
            raise FileNotFoundError(
                f"模型工件缺失：{p}\n请先运行：python scripts/freeze_model.py")
        with open(p, "rb") as f:
            art = pickle.load(f)
        self.artifact_path = p
        self.feature_bank: FeatureBank = art["feature_bank"]
        self.model: SkClassifier = art["classifier"]
        self.manifest: Dict = art["manifest"]
        self.tau_auto = float(self.manifest["taus"]["auto"])
        self.tau_review = float(self.manifest["taus"]["review"])
        self.labels: List[str] = list(self.manifest["labels"])
        # 反查词表：解释层需要把特征下标翻回 token
        self.terms: List[str] = [""] * self.feature_bank.dim
        for w, i in self.feature_bank.vec.vocab.items():
            if 0 <= i < len(self.terms):
                self.terms[i] = w

    # ------------------------------------------------------------ 元信息
    def model_card(self) -> Dict:
        return {
            "model_version": self.manifest["version"],
            "artifact_sha256": self._artifact_hash(),
            "labels": self.labels,
            "feature_dim": self.feature_bank.dim,
            "trained_window": self.manifest["trained_window"],
            "train_rows": self.manifest["train_rows"],
            "taus": self.manifest["taus"],
            "cost_model": self.manifest["cost_model"],
            "dev_metrics": self.manifest["dev_metrics"],
            "limitations": self.manifest["limitations"],
        }

    def _artifact_hash(self) -> str:
        h = hashlib.sha256()
        with open(self.artifact_path, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        return h.hexdigest()[:16]

    # ------------------------------------------------------------ 校验
    def validate(self, request: Dict) -> str:
        if not isinstance(request, dict):
            raise InputError("E_BODY", "请求体必须是 JSON 对象", field="body", status=400)
        if "narrative" not in request:
            raise InputError("E_MISSING", "缺少必填字段 narrative")
        raw = request["narrative"]
        if not isinstance(raw, str):
            raise InputError("E_TYPE", "narrative 必须是字符串")
        text = raw.strip()
        if not text:
            raise InputError("E_EMPTY", "narrative 为空")
        if len(text) < MIN_CHARS:
            raise InputError("E_TOO_SHORT",
                             f"叙述过短（{len(text)} 字符，至少 {MIN_CHARS}）")
        if len(text) > MAX_CHARS:
            raise InputError("E_TOO_LONG",
                             f"叙述过长（{len(text)} 字符，上限 {MAX_CHARS}）")
        if _control_ratio(text) > MAX_CONTROL_RATIO:
            raise InputError("E_CONTROL_CHARS", "含过多控制字符，疑似二进制或乱码")
        if _ascii_letter_ratio(text) < MIN_ASCII_LETTER_RATIO:
            raise InputError("E_LANG", "当前版本仅支持英文叙述")
        tokens = re.findall(r"[a-z][a-z'\-]{1,}", text.lower())
        if len(tokens) < MIN_TOKENS:
            raise InputError("E_TOO_FEW_WORDS",
                             f"实词过少（{len(tokens)} 个，至少 {MIN_TOKENS}）")
        return text

    # ------------------------------------------------------------ 推理
    def _matrix(self, text: str) -> sp.csr_matrix:
        row = self.feature_bank.vec.transform(text)
        if not row:
            # 全部是未登录词：返回空行，交由路由层转人工
            return sp.csr_matrix((1, self.feature_bank.dim))
        cols = [j for j, _ in row]
        vals = [v for _, v in row]
        return sp.csr_matrix((vals, (np.zeros(len(cols), dtype=np.int32), cols)),
                             shape=(1, self.feature_bank.dim))

    def _decide(self, proba: np.ndarray, chars: int) -> Decision:
        return decide(proba, chars, self.labels, self.tau_auto, self.tau_review)

    def explain(self, row: sp.csr_matrix, label: str, top_k: int = 5) -> List[Dict]:
        """线性权重的加性贡献：coef[label] * x，取正向最大者。"""
        clf = self.model.clf
        coef = getattr(clf, "coef_", None)
        if coef is None:
            return []
        k = self.labels.index(label) if label in self.labels else 0
        w = coef[k] if coef.ndim > 1 else coef
        cx = row.tocsr()
        contrib = {}
        for j, v in zip(cx.indices, cx.data):
            contrib[int(j)] = float(w[j] * v)
        top = sorted(contrib.items(), key=lambda kv: -kv[1])[:top_k]
        return [{"term": self.terms[j] or f"#{j}", "weight": round(val, 4)}
                for j, val in top if val > 0]

    def triage(self, request: Dict) -> Dict:
        t0 = time.perf_counter()
        rid = (request.get("request_id") if isinstance(request, dict) else None) \
            or uuid.uuid4().hex[:12]
        text = self.validate(request)
        row = self._matrix(text)
        proba = self.model.predict_proba(row)[0]
        dec = self._decide(proba, len(text))
        order = np.argsort(-proba)[:3]
        top3 = [{"label": self.labels[int(i)], "label_zh": self.manifest["labels_zh"].get(
            self.labels[int(i)], self.labels[int(i)]), "score": round(float(proba[int(i)]), 4)}
            for i in order]
        reasons = list(dec.reasons)
        if len(row.indices) == 0:
            reasons.append("清洗后没有命中词表中的任何词，特征向量为空")
            if dec.status == "auto":
                dec = Decision("escalate", DESK["escalate"], None, dec.confidence,
                               dec.margin, reasons)
        else:
            hits = self.explain(row, dec.label or self.labels[int(order[0])])
            if hits:
                terms = "、".join(f"{h['term']}({h['weight']:.2f})" for h in hits[:3])
                reasons.append(f"主要依据：{terms}")
        payload = {
            "request_id": rid,
            "status": dec.status,
            "desk": dec.desk,
            "route": QUEUE_BY_LABEL.get(dec.label, "专家分诊台") if dec.status == "auto"
                     else dec.desk,
            "label": dec.label,
            "label_zh": self.manifest["labels_zh"].get(dec.label, dec.label) if dec.label else None,
            "confidence": round(dec.confidence, 4),
            "margin": round(dec.margin, 4),
            "top3": top3,
            "explanation": self.explain(row, dec.label) if dec.label else [],
            "reasons": reasons,
            "text_stats": {"chars": len(text), "tokens": len(row.indices)},
            "model_version": self.manifest["version"],
            "latency_ms": round((time.perf_counter() - t0) * 1000, 2),
        }
        return payload

    # ------------------------------------------------------------ 批量
    def batch(self, requests: Sequence[Dict]) -> List[Dict]:
        return [self.triage(r) for r in requests]
