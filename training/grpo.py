"""两个离散决策的 GRPO 训练。策略输入为题面，动作是答案索引与证据包索引。"""

import math
import random
from dataclasses import asdict
from statistics import fmean

from .reward import Case, Packet, evaluate


def softmax(logits: list[float]) -> list[float]:
    shift = max(logits)
    weights = [math.exp(z - shift) for z in logits]
    total = sum(weights)
    return [w / total for w in weights]


def gradient(logits, old, actions, advantages):
    """裁剪目标对 logits 的解析梯度，参考策略为初始化时的均匀分布。"""
    p = softmax(logits)
    terms = [0.0] * len(p)
    for action, advantage in zip(actions, advantages, strict=True):
        ratio = p[action] / old[action]
        if (advantage > 0 and ratio > 1.28) or (advantage < 0 and ratio < 0.80):
            continue
        terms[action] += ratio * advantage / len(actions)
    # d log p(a) / dz_j = 1[a=j] - p(j)
    total = sum(terms)
    # 对均匀参考分布，KL(p || ref) = log(|A|) - H(p)。
    center = sum(prob * z for prob, z in zip(p, logits))
    return [
        term - prob * total - (0.001 + 0.0001) * prob * (z - center)
        for prob, term, z in zip(p, terms, logits)
    ]


def fit(cases: list[Case], *, epochs=80, group_size=8, seed=42, lr=1.5):
    rng = random.Random(seed)
    # 两个无配对关系的全局动作表。空动作分别表示未作答和跳过检索。
    answers = sorted({""} | {case.answer for case in cases})
    packets = sorted({Packet()} | {case.support for case in cases})
    policy = {case.question: [[0.0] * len(answers), [0.0] * len(packets)] for case in cases}

    def rollout(case, a, e):
        packet = packets[e]
        return evaluate(case, answers[a], packet, set(packet.chunks))

    history = []
    for epoch in range(epochs):
        scores = []
        active = 0
        for case in cases:
            heads = policy[case.question]
            old = [softmax(z) for z in heads]
            actions = [rng.choices(range(len(p)), weights=p, k=group_size) for p in old]
            rewards = [rollout(case, a, e)["score"] for a, e in zip(*actions)]
            center = fmean(rewards)
            advantages = [r - center for r in rewards]
            active += max(rewards) > min(rewards)
            scores.append(center)
            # 同一批动作做三次梯度上升，分母固定为采样时的概率。
            for z, p, indices in zip(heads, old, actions):
                for _ in range(3):
                    grad = gradient(z, p, indices, advantages)
                    z[:] = [x + lr * g for x, g in zip(z, grad)]
        if epoch in (0, epochs - 1):
            history.append(
                {
                    "epoch": epoch + 1,
                    "sampled_score": round(fmean(scores), 6),
                    "active_groups": active,
                }
            )

    greedy = [rollout(c, *(z.index(max(z)) for z in policy[c.question])) for c in cases]
    metrics = {key: round(fmean(row[key] for row in greedy), 6) for key in greedy[0]}
    summary = {
        "cases": len(cases),
        "group_size": group_size,
        "seed": seed,
        "lr": lr,
        "history": history,
        "train_greedy": metrics,
    }
    state = {"answers": answers, "packets": [asdict(p) for p in packets], "logits": policy}
    return summary, state
