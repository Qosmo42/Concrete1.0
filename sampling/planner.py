"""Answer-centred bounded search, proof checks and deterministic QA selection."""

import hashlib
import math
from dataclasses import dataclass
from itertools import chain, combinations, islice
from random import Random

from .graph import REQUIRED, Branch, Graph, Proof


@dataclass(frozen=True)
class Policy:
    min_hops: int
    max_hops: int
    min_incoming: int
    chain_documents: int


POLICIES = {
    "easy": Policy(1, 3, 1, 1),
    "general": Policy(3, 7, 3, 1),
    "hard": Policy(3, 7, 3, 4),
}


def families(edges):
    return {e.family or e.predicate for e in edges}


def branches(graph: Graph, answer: str, policy: Policy) -> list[Branch]:
    """Bound the reverse beam, then rank retained paths by quality and information."""

    def rank(branch):
        quality = sum(e.quality for e in branch) / len(branch)
        gain = 1 - math.log1p(len(graph.solve(branch).answers)) / math.log1p(graph.node_count)
        return -(0.55 * quality + 0.20 * gain), -len(families(branch)), -len(branch), branch

    result = []
    beam = [()]
    for _ in range(policy.max_hops):
        expanded = []
        for tail in beam:
            current = tail[0].subject if tail else answer
            used = {answer, *(edge.subject for edge in tail)}
            for edge in graph.incoming.get(current, ())[:24]:
                if edge.subject in used or (tail and not graph.adjacent(edge, tail[0])):
                    continue
                path = (edge, *tail)
                if len({e.article_id for e in path}) <= policy.chain_documents:
                    expanded.append(path)
        if not expanded:
            break
        beam = sorted(expanded, key=rank)[:48]
        result.extend(beam)
    return sorted(result, key=rank)[:24]


def proofs(graph, answer, policy):
    paths = branches(graph, answer, policy)
    for path in paths:
        if len(path) >= policy.min_hops:
            yield (path,)
    local = [p for p in paths if len({e.article_id for e in p}) == 1]
    for size in (2, 3):
        for star in combinations(local, size):
            hops = sum(map(len, star))
            if not policy.min_hops <= hops <= policy.max_hops:
                continue
            if len({p[0].subject for p in star}) != size:
                continue
            if len({e.triple for p in star for e in p}) != hops:
                continue
            if graph.connected(star):
                yield tuple(sorted(star))


def indispensable(solutions, proof):
    """Removing any STAR branch or contributing paper must break uniqueness."""
    if len(proof) == 1:
        return True
    papers = [branch[0].article_id for branch in proof]
    removals = [{i} for i in range(len(proof))]
    removals.extend({i for i, doc in enumerate(papers) if doc == paper} for paper in set(papers))
    for removed in removals:
        retained = [s.answers for i, s in enumerate(solutions) if i not in removed]
        if retained and len(set.intersection(*retained)) == 1:
            return False
    return True


def query_slots(proof):
    return [(p[0].subject, [e.predicate for e in p]) for p in proof]


def render(slots):
    clues = [f"从「{anchor}」依次沿“{' → '.join(predicates)}”查找" for anchor, predicates in slots]
    if len(clues) == 1:
        return clues[0] + "，最终指向哪个实体？"
    return "，再".join(clues) + "。这些线索共同指向哪个实体？"


def retrieve(graph, slots):
    """Use only public query slots, without access to answer or proof IDs."""
    recalled = set()
    calls = 0
    for anchor, predicates in slots:
        frontier = {anchor}
        for predicate in predicates:
            hits = [
                e
                for src in frontier
                for e in graph.outgoing.get(src, ())
                if e.predicate == predicate
            ]
            hits = sorted(hits, key=lambda e: (-e.quality, e))[:10]
            recalled.update(e.chunk_id for e in hits)
            frontier = {e.object for e in hits}
            calls += 1
    return calls, recalled


def verify_hard(graph, proof, solved, answer):
    """Apply conceptual proof and retrieval checks after alias resolution."""
    if any(sum(path[-1] == answer for path in s.paths) != 1 for s in solved):
        return None
    incident = chain(graph.incoming.get(answer, ()), graph.outgoing.get(answer, ()))
    if len({e.triple for e in incident}) < 2:
        return None
    semantic = [p[k] for p, s in zip(proof, solved) for k in sorted(s.semantic_steps)]
    count = len(semantic)
    if not 3 <= count <= 7 or sum(map(len, proof)) - count > 2:
        return None
    if not {e.subject for p in proof for e in p} - {p[0].subject for p in proof} - {answer}:
        return None
    claim_layers = {"claim", "claimlayer", "conclusion", "结论", "论断", "结论与讨论"}
    if not any(e.layer.casefold().replace("_", "") in claim_layers for e in semantic):
        return None
    groups = {(e.article_id, e.chunk_id, e.layer) for p in proof for e in p}
    if len(groups) < 2:
        return None
    audit = {
        "semantic_positions": [sorted(s.semantic_steps) for s in solved],
        "path_counts": [s.path_counts for s in solved],
    }
    if len(proof) == 1:
        result = solved[0]
        if not result.nonexpanding:
            return None
        for i, candidates in enumerate(result.endpoints):
            if candidates == {answer} and sum(k <= i for k in result.semantic_steps) <= 2:
                return None
    else:
        papers = {p[0].article_id for p in proof}
        if len(papers) not in (1, len(proof)):
            return None
        support = [graph.support[e.triple] for p in proof for e in p]
        if set.intersection(*[{chunk for _, chunk in values} for values in support]):
            return None
        if len(papers) > 1 and set.intersection(
            *[{doc for doc, _ in values} for values in support]
        ):
            return None
        calls, recalled = retrieve(graph, query_slots(proof))
        covered = sum(e.chunk_id in recalled for e in semantic)
        if calls > 8 or covered * 3 < count * 2:
            return None
        audit.update(retrieval_calls=calls, covered_semantic_steps=covered)
    return audit


def evaluate(graph: Graph, proof: Proof, difficulty: str, *, raw: Graph, raw_proof: Proof):
    """Solve globally and ablate one constraint at a time before rendering."""
    edges = list(chain.from_iterable(proof))
    if len(families(edges)) < min(2, len(edges)):
        return None
    answer = proof[0][-1].object
    solved = [graph.solve(p) for p in proof]
    if set.intersection(*(s.answers for s in solved)) != {answer} or not indispensable(
        solved, proof
    ):
        return None
    audit = {}
    hops = len(edges)
    if difficulty == "hard":
        audit = verify_hard(graph, proof, solved, answer)
        if audit is None:
            return None
        hops = sum(len(s.semantic_steps) for s in solved)
    # V5.2 selects semantic positions, while the ablation at each position
    # belongs to its original V5.1 branch before concept aliases were merged.
    for i, branch in enumerate(raw_proof):
        positions = solved[i].semantic_steps if difficulty == "hard" else range(len(branch))
        for pos in positions:
            alternatives = raw.solve(branch, wildcard=pos).answers
            if difficulty == "easy":
                for j, result in enumerate(solved):
                    if i != j:
                        alternatives.intersection_update(result.answers)
            if len(alternatives) < 2:
                return None
    question = render(query_slots(proof))
    concept = graph.canonical(answer)
    if any(name.casefold() in question.casefold() for name in {concept, *graph.surfaces[concept]}):
        return None
    return {
        "id": difficulty + "-" + hashlib.sha256(question.encode()).hexdigest()[:16],
        "difficulty": difficulty,
        "question": question,
        "answer": answer,
        "topology": "STAR" if len(proof) > 1 else "CHAIN",
        "semantic_hop_count": hops,
        "max_branch_depth": max(map(len, proof)),
        "evidence": list(dict.fromkeys(e.chunk_id for e in edges)),
        "proof": [[{key: getattr(e, key) for key in REQUIRED} for e in p] for p in proof],
        "verification": {
            "candidate_counts": [[len(v) for v in s.endpoints] for s in solved],
            **audit,
        },
    }


def candidates(raw, graph, difficulty):
    policy = POLICIES[difficulty]
    seen = set()
    for answer, incoming in sorted(raw.incoming.items()):
        if len({e.triple for e in incoming}) < policy.min_incoming:
            continue
        produced = 0
        for proof in proofs(raw, answer, policy):
            raw_proof = proof
            if difficulty == "hard":
                raw_solutions = [raw.solve(p) for p in proof]
                if set.intersection(*(s.answers for s in raw_solutions)) != {answer}:
                    continue
                if not indispensable(raw_solutions, proof):
                    continue
                paired = sorted((tuple(graph.normalize(e) for e in p), p) for p in proof)
                proof, raw_proof = zip(*paired)
                if len({p[0].subject for p in proof}) != len(proof):
                    continue
                if len({e.triple for p in proof for e in p}) < sum(map(len, proof)):
                    continue
                if any(len({p[0].subject, *(e.object for e in p)}) <= len(p) for p in proof):
                    continue
            row = evaluate(graph, proof, difficulty, raw=raw, raw_proof=raw_proof)
            if row and row["question"] not in seen:
                seen.add(row["question"])
                yield row
                produced += 1
                if produced == 48:
                    break


def ordered(rows, difficulty, limit, seed, seen):
    Random(seed).shuffle(rows)

    def available(group):
        return (row for row in group if row["question"] not in seen)

    if difficulty == "easy":
        buckets = [available([r for r in rows if r["semantic_hop_count"] == h]) for h in (1, 2, 3)]
        for i in range(limit):
            row = next(buckets[i % 3], None)
            if row:
                yield row
        return
    if difficulty == "general":
        first = [r for r in rows if r["semantic_hop_count"] <= 4]
        second = [r for r in rows if r["semantic_hop_count"] >= 5]
        n = round(0.4 * limit)
    else:
        first = [r for r in rows if r["topology"] == "CHAIN"]
        second = [r for r in rows if r["topology"] == "STAR"]
        n = round(0.25 * limit)
    yield from islice(available(first), n)
    yield from islice(available(second), limit - n)
    yield from available(rows)


def generate(data: dict, difficulty="all", limit=12, seed=13):
    """Sample up to limit QA records per difficulty, with unique question text."""
    if difficulty not in (*POLICIES, "all") or limit < 1:
        raise ValueError("Expected easy, general, hard or all and a positive limit")
    raw = Graph(data)
    levels = list(reversed(POLICIES)) if difficulty == "all" else [difficulty]
    seen = set()
    streams = {}
    for level in levels:
        graph = Graph(data, merge_aliases=True) if level == "hard" else raw
        rows = list(candidates(raw, graph, level))
        streams[level] = ordered(rows, level, limit, seed, seen)
    selected = {level: [] for level in levels}
    for _ in range(limit):
        for level, stream in streams.items():
            row = next(stream, None)
            if row:
                selected[level].append(row)
                seen.add(row["question"])
    return list(chain.from_iterable(selected[level] for level in reversed(levels)))
