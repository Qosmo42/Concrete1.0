from __future__ import annotations

import argparse
from pathlib import Path

from ortools.sat.python import cp_model

from assembler import assemble_chain, expected_assembled_length, validate_chain
from graph import build_graph
from loader import load_fragments_from_file
from models import Fragment


def solve_exact_trail(
    fragments: list[Fragment],
    *,
    time_limit_sec: float = 30.0,
) -> tuple[list[Fragment], str, float]:
    model = cp_model.CpModel()
    n_edges = len(fragments)

    nodes = sorted({f.start for f in fragments} | {f.end for f in fragments})
    node_to_idx = {node: i for i, node in enumerate(nodes)}
    n_nodes = len(nodes)

    out_edges: list[list[int]] = [[] for _ in range(n_nodes)]
    in_edges: list[list[int]] = [[] for _ in range(n_nodes)]
    for i, frag in enumerate(fragments):
        out_edges[node_to_idx[frag.start]].append(i)
        in_edges[node_to_idx[frag.end]].append(i)

    # x[i] = 1, якщо фрагмент i входить у ланцюжок
    x = [model.NewBoolVar(f"x_{i}") for i in range(n_edges)]
    # s[v] = 1 — початок шляху, t[v] = 1 — кінець
    s = [model.NewBoolVar(f"s_{v}") for v in range(n_nodes)]
    t = [model.NewBoolVar(f"t_{v}") for v in range(n_nodes)]

    model.Add(sum(s) == 1)
    model.Add(sum(t) == 1)

    # 1. Баланс степенів для одного відкритого або замкненого шляху
    for v in range(n_nodes):
        out_sum = sum(x[i] for i in out_edges[v])
        in_sum = sum(x[i] for i in in_edges[v])
        model.Add(out_sum - in_sum == s[v] - t[v])

    # 2. Зв'язність через потік (дозволяє проходити вершини скільки завгодно разів!)
    f = [model.NewIntVar(0, n_edges, f"f_{i}") for i in range(n_edges)]
    for i in range(n_edges):
        model.Add(f[i] <= n_edges * x[i])

    # Кожна вершина споживає 1 одиницю потоку за кожне використане ВХІДНЕ ребро,
    # а старт s додатково видає потік, рівний total_used.
    total_used = sum(x)
    for v in range(n_nodes):
        flow_in = sum(f[i] for i in in_edges[v])
        flow_out = sum(f[i] for i in out_edges[v])
        demand = sum(x[i] for i in in_edges[v])
        # Якщо s[v] == 1: flow_out - flow_in == total_used - demand
        # Якщо s[v] == 0: flow_in - flow_out == demand
        model.Add(flow_out - flow_in == total_used - demand).OnlyEnforceIf(s[v])
        model.Add(flow_in - flow_out == demand).OnlyEnforceIf(s[v].Not())

    model.Maximize(total_used)

    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = time_limit_sec
    solver.parameters.num_search_workers = 8

    status = solver.Solve(model)
    status_name = solver.StatusName(status)

    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        return [], status_name, solver.BestObjectiveBound()

    # Відновлення Ейлерового шляху (Hierholzer) — гарантує збірку ВСІХ вибраних ребер
    chosen = [fragments[i] for i in range(n_edges) if solver.Value(x[i]) == 1]
    start_node = nodes[next(v for v in range(n_nodes) if solver.Value(s[v]) == 1)]

    adj: dict[str, list[Fragment]] = {}
    for frag in chosen:
        adj.setdefault(frag.start, []).append(frag)

    stack_nodes = [start_node]
    stack_edges: list[Fragment] = []
    result_reversed: list[Fragment] = []

    while stack_nodes:
        cur = stack_nodes[-1]
        if adj.get(cur):
            edge = adj[cur].pop()
            stack_nodes.append(edge.end)
            stack_edges.append(edge)
        else:
            stack_nodes.pop()
            if stack_edges:
                result_reversed.append(stack_edges.pop())

    path = list(reversed(result_reversed))
    return path, status_name, solver.BestObjectiveBound()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("input_file", type=Path)
    parser.add_argument("--time-limit", type=float, default=30.0)
    args = parser.parse_args()

    fragments = load_fragments_from_file(args.input_file, strict=True)
    _ = build_graph(fragments)

    path, status_name, bound = solve_exact_trail(fragments, time_limit_sec=args.time_limit)
    report = validate_chain(path)
    chain = assemble_chain(path)

    print(f"Статус CP-SAT: {status_name} | Верхня межа: {bound:.0f}")
    print(f"Використано: {len(path)}/{len(fragments)}")
    print(f"Довжина рядка: {len(chain)} (очікувано: {expected_assembled_length(path)})")
    print(f"Валідність: {'OK' if report.is_valid else 'FAIL'}")
    print(f"Ланцюжок: {chain}")


if __name__ == "__main__":
    main()