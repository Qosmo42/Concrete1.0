from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass

from models import Fragment, GraphStats


@dataclass
class PuzzleGraph:
    """Орієнтований мультиграф стиків (00..99), де ребра — це Fragment."""

    fragments: tuple[Fragment, ...]
    adj: dict[str, list[Fragment]]
    stats: GraphStats

    def neighbors(self, node: str) -> list[Fragment]:
        return self.adj.get(node, [])

    def rank_start_candidates(self) -> list[str]:
        """Сортує стартові вершини: спочатку з надлишком виходів, далі за out_deg."""
        nodes = list(self.adj.keys())
        return sorted(
            nodes,
            key=lambda node: (
                self.stats.imbalance.get(node, 0) <= 0,
                -self.stats.imbalance.get(node, 0),
                -self.stats.out_deg.get(node, 0),
                node,
            ),
        )

    def top_imbalances(self, limit: int = 5) -> list[tuple[str, int, int, int]]:
        """Повертає (node, in_deg, out_deg, imbalance) для найпомітніших вершин."""
        rows = [
            (
                node,
                self.stats.in_deg.get(node, 0),
                self.stats.out_deg.get(node, 0),
                self.stats.imbalance.get(node, 0),
            )
            for node in self.adj
        ]
        rows.sort(key=lambda row: (-abs(row[3]), -row[2], row[0]))
        return rows[:limit]

    def component_summary(self) -> tuple[int, int, int]:
        """Повертає кількість слабких компонентів, максимум ребер у компоненті та мінімум додаткових ланцюжків."""
        undirected: dict[str, set[str]] = {node: set() for node in self.stats.in_deg}
        for frag in self.fragments:
            undirected[frag.start].add(frag.end)
            undirected[frag.end].add(frag.start)

        seen: set[str] = set()
        comp_count = 0
        max_edges_in_comp = 0

        for node in undirected:
            if node in seen:
                continue
            comp_count += 1
            stack = [node]
            comp_nodes: set[str] = set()
            seen.add(node)
            while stack:
                cur = stack.pop()
                comp_nodes.add(cur)
                for nxt in undirected[cur]:
                    if nxt not in seen:
                        seen.add(nxt)
                        stack.append(nxt)

            edge_sum = sum(1 for frag in self.fragments if frag.start in comp_nodes)
            max_edges_in_comp = max(max_edges_in_comp, edge_sum)

        positive_excess = sum(max(0, value) for value in self.stats.imbalance.values())
        min_extra_trails = max(0, positive_excess - 1)
        return comp_count, max_edges_in_comp, min_extra_trails


def build_graph(fragments: list[Fragment] | tuple[Fragment, ...]) -> PuzzleGraph:
    """Будує PuzzleGraph і обчислює GraphStats для будь-якого набору фрагментів."""
    frag_tuple = tuple(fragments)
    adj: dict[str, list[Fragment]] = defaultdict(list)
    in_deg: dict[str, int] = defaultdict(int)
    out_deg: dict[str, int] = defaultdict(int)
    nodes: set[str] = set()

    for frag in frag_tuple:
        adj[frag.start].append(frag)
        out_deg[frag.start] += 1
        in_deg[frag.end] += 1
        nodes.add(frag.start)
        nodes.add(frag.end)

    # Фіксуємо детермінований порядок ребер у списках суміжності.
    ordered_adj: dict[str, list[Fragment]] = {
        node: sorted(adj[node], key=lambda f: (f.end, f.id))
        for node in sorted(adj.keys())
    }

    imbalance = {
        node: out_deg.get(node, 0) - in_deg.get(node, 0)
        for node in nodes
    }

    stats = GraphStats(
        node_count=len(nodes),
        edge_count=len(frag_tuple),
        in_deg={node: in_deg.get(node, 0) for node in sorted(nodes)},
        out_deg={node: out_deg.get(node, 0) for node in sorted(nodes)},
        imbalance=imbalance,
    )

    return PuzzleGraph(
        fragments=frag_tuple,
        adj=ordered_adj,
        stats=stats,
    )