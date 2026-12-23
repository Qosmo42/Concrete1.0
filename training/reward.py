"""可复算的 KG 问答评分。组内证据可以替代，逐组核对覆盖情况。"""

import re
import unicodedata
from dataclasses import dataclass


@dataclass(frozen=True, order=True)
class Packet:
    chunks: tuple[str, ...] = ()
    # (subject, predicate, object, chunk_id)
    edges: tuple[tuple[str, str, str, str], ...] = ()


@dataclass(frozen=True)
class Case:
    id: str
    question: str
    difficulty: str
    answer: str
    support: Packet
    evidence_groups: tuple[frozenset[str], ...] = ()

    @property
    def groups(self) -> tuple[frozenset[str], ...]:
        return self.evidence_groups or tuple(frozenset([c]) for c in self.support.chunks)


def normalize(value: str) -> str:
    text = unicodedata.normalize("NFKC", value).strip().strip("\"'“”‘’`。．. ")
    return re.sub(r"\s+", " ", text).casefold()


def answer_weight(case: Case) -> float:
    if normalize(case.answer) in normalize(case.question):
        return 0.0
    groups = len(case.groups)
    if groups < 3:
        return 0.30
    return 0.15 - 0.07 * min(1.0, (groups - 3) / 5)


def reasoning_score(gold: Packet, result: Packet, grounded: set[str]) -> float:
    """比较节点、关系、方向和有证据支持的边。无参考路径时不给路径分。"""
    if not gold.edges:
        return 0.0

    def nodes(edges):
        return {node for s, _, o in edges for node in (s, o)}

    def f1(a, b):
        return 2 * len(a & b) / (len(a) + len(b))

    expected = {edge[:3] for edge in gold.edges}
    predicted = {edge[:3] for edge in result.edges}
    comparable = expected | {(o, p, s) for s, p, o in expected}
    direction = len(predicted & expected) / max(1, len(predicted & comparable))
    supported = {edge for edge in result.edges if edge[3] in grounded}
    coverage = len(supported.intersection(gold.edges)) / len(gold.edges)
    return (
        0.25 * f1(nodes(expected), nodes(predicted))
        + 0.40 * f1(expected, predicted)
        + 0.15 * direction
        + 0.20 * coverage
    )


def evaluate(case: Case, answer: str, cited: Packet, observed: set[str]) -> dict:
    """observed 由环境记录，避免模型只靠猜中引用 ID 获得检索分。"""
    groups = case.groups
    gold = set().union(*groups)
    submitted = set(cited.chunks)
    grounded = submitted & observed & gold
    recall = sum(bool(grounded & group) for group in groups) / len(groups)
    precision = len(grounded) / len(submitted) if submitted else 0.0
    retrieval = 0.60 * recall + 0.40 * precision
    reasoning = reasoning_score(case.support, cited, grounded)
    valid = bool(normalize(answer))
    protocol = bool(observed)
    exact = normalize(answer) == normalize(case.answer)
    passed = exact and valid and protocol and recall == 1 and precision >= 0.5

    # 训练信号。答案与检索的合计权重恒为 0.65。
    weight = answer_weight(case)
    score = (
        0.05 * valid
        + 0.10 * protocol
        + weight * exact
        + (0.65 - weight) * retrieval
        + 0.15 * reasoning
        + 0.05 * passed
    )
    score -= 0.10 * min(1.0, len(submitted - observed) / 3)
    if len(submitted) > 3 * len(groups):
        score *= 0.5

    # 单一只读索引，调用类型与索引版本固定。验收奖励受答案正确性门控。
    policy = (valid + protocol + 2) / 4
    process = 0.45 * retrieval + 0.45 * reasoning + 0.10 * policy
    return {
        "score": round(min(1.0, max(0.0, score)), 6),
        "bench_reward": round(exact * (0.60 + 0.40 * process), 6),
        "passed": float(passed),
        "answer_exact": float(exact),
        "evidence_group_recall": recall,
        "citation_precision": precision,
        "retrieval_score": retrieval,
        "reasoning_score": reasoning,
    }
