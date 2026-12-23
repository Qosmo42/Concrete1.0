"""Run with python -m training from the repository root."""

import argparse
import json
import math
from pathlib import Path

from .grpo import fit
from .reward import Case, Packet, normalize


def parse_case(row: dict) -> Case:
    def nonempty(value):
        return isinstance(value, str) and bool(value.strip())

    def id_list(value):
        return isinstance(value, list) and bool(value) and all(map(nonempty, value))

    fields = ("id", "question", "answer", "difficulty")
    if not isinstance(row, dict) or not all(nonempty(row.get(k)) for k in fields):
        raise ValueError("id、question、answer 和 difficulty 必须为非空字符串")
    if row["difficulty"] not in {"easy", "general", "hard"}:
        raise ValueError("未知难度标签")
    if not normalize(row["answer"]):
        raise ValueError("规范化后答案为空")

    chunks = row.get("evidence")
    if not id_list(chunks):
        raise ValueError("evidence 必须是非空证据 ID 列表")
    groups = ()
    if "evidence_groups" in row:
        raw = row["evidence_groups"]
        if not isinstance(raw, list) or not raw or not all(map(id_list, raw)):
            raise ValueError("evidence_groups 必须为非空列表，每组至少包含一条证据 ID")
        groups = tuple(frozenset(group) for group in raw)
        if set().union(*groups) != set(chunks):
            raise ValueError("evidence_groups 的并集与 evidence 不符")
    proof = row.get("proof", [])
    if not isinstance(proof, list) or not all(isinstance(b, list) for b in proof):
        raise ValueError("proof 必须是分支列表")
    edges = set()
    keys = ("subject", "predicate", "object", "chunk_id")
    for branch in proof:
        if not branch:
            raise ValueError("proof 分支不能为空")
        previous = None
        for edge in branch:
            if not isinstance(edge, dict) or not all(nonempty(edge.get(k)) for k in keys):
                raise ValueError("proof 边缺少 subject、predicate、object 或 chunk_id")
            if edge["chunk_id"] not in chunks:
                raise ValueError("proof 的 chunk_id 未列入 evidence")
            if previous is not None and previous != edge["subject"]:
                raise ValueError("proof 分支的相邻边不连续")
            previous = edge["object"]
            edges.add(tuple(edge[k] for k in keys))
        if normalize(previous) != normalize(row["answer"]):
            raise ValueError("proof 终点与答案不一致")
    support = Packet(tuple(sorted(set(chunks))), tuple(sorted(edges)))
    return Case(row["id"], row["question"], row["difficulty"], row["answer"], support, groups)


def read_cases(path: Path) -> list[Case]:
    cases, ids = [], set()
    with path.open(encoding="utf-8") as stream:
        for line_no, line in enumerate(stream, 1):
            if not line.strip():
                continue
            try:
                case = parse_case(json.loads(line))
                if case.id in ids:
                    raise ValueError(f"重复 id {case.id}")
            except ValueError as error:
                raise ValueError(f"第 {line_no} 行，{error}") from error
            cases.append(case)
            ids.add(case.id)
    if not cases:
        raise ValueError("数据文件为空")
    return cases


def main():
    parser = argparse.ArgumentParser(description="KG 问答离线 GRPO 示例")
    parser.add_argument("--data", type=Path, default=Path(__file__).with_name("toy.jsonl"))
    parser.add_argument("--output", type=Path, help="将指标、两个动作表和策略参数保存为 JSON")
    parser.add_argument("--epochs", type=int, default=80)
    parser.add_argument("--group-size", type=int, default=8)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--lr", type=float, default=1.5)
    args = parser.parse_args()
    if args.epochs < 1 or args.group_size < 2 or not math.isfinite(args.lr) or args.lr <= 0:
        parser.error("epochs 至少为 1，group-size 至少为 2，lr 应为有限正数")
    try:
        cases = read_cases(args.data)
        if args.output and args.data.resolve() == args.output.resolve():
            parser.error("输出文件与输入文件相同")
        metrics, state = fit(
            cases, epochs=args.epochs, group_size=args.group_size, seed=args.seed, lr=args.lr
        )
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            data = json.dumps({"metrics": metrics, **state}, ensure_ascii=False, indent=2)
            args.output.write_text(data + "\n", encoding="utf-8")
    except (ValueError, OSError) as error:
        parser.error(str(error))
    print(json.dumps(metrics, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
