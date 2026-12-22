from __future__ import annotations

from collections import defaultdict
import random
import time

from assembler import assemble_chain
from graph import PuzzleGraph
from models import Fragment, SolveResult


class PuzzleSolver:
    """Пошук максимально довгого ланцюжка для довільного набору 6-значних фрагментів."""

    def __init__(
        self,
        graph: PuzzleGraph,
        *,
        time_limit_sec: float = 5.0,
        max_starts: int = 40,
        beam_width: int = 400,
        max_backtrack_nodes: int = 400_000,
        seed: int = 42,
    ) -> None:
        self.graph = graph
        self.time_limit_sec = time_limit_sec
        self.max_starts = max_starts
        self.beam_width = beam_width
        self.max_backtrack_nodes = max_backtrack_nodes
        self.rng = random.Random(seed)

    def solve(self) -> SolveResult:
        start_time = time.perf_counter()
        deadline = start_time + self.time_limit_sec
        fragments = self.graph.fragments
        total = len(fragments)

        if total == 0:
            return SolveResult(
                path=(),
                chain="",
                elapsed_sec=0.0,
                total_fragments=0,
                is_complete_heuristic=True,
            )

        best_path: list[Fragment] = []

        def consider(candidate: list[Fragment]) -> None:
            nonlocal best_path
            if len(candidate) <= len(best_path):
                return
            improved = self._splice_unused_cycles(candidate)
            if len(improved) > len(best_path):
                best_path = improved

        # 1. Базові старти (детерміновані + рандомізовані).
        candidates = self.graph.rank_start_candidates()
        for node in candidates[: self.max_starts]:
            consider(self._greedy_trail(start_node=node, prefer_random_tie=False))

        for _ in range(300):
            if time.perf_counter() >= deadline:
                break
            node = self.rng.choice(candidates)
            consider(self._greedy_trail(start_node=node, prefer_random_tie=True))

        # 2. Розбиття на реберно-неперетинні ланцюжки і спроба зшити їх через спільні вузли.
        trails = self._collect_edge_disjoint_trails(deadline=deadline)
        merged = self._merge_trails(trails)
        consider(merged)

        # 3. Simulated Annealing: руйнуємо випадкове вікно, добудовуємо і вшиваємо цикли.
        best_path = self._simulated_annealing(
            initial_path=best_path,
            deadline=deadline,
        )

        elapsed = time.perf_counter() - start_time
        best_tuple = tuple(best_path)
        return SolveResult(
            path=best_tuple,
            chain=assemble_chain(best_tuple),
            elapsed_sec=elapsed,
            total_fragments=total,
            is_complete_heuristic=(len(best_tuple) == total),
            visited_nodes=0,
            hit_limit=(time.perf_counter() >= deadline and len(best_tuple) < total),
        )

    def _collect_edge_disjoint_trails(self, deadline: float) -> list[list[Fragment]]:
        used: set[int] = set()
        trails: list[list[Fragment]] = []
        candidates = self.graph.rank_start_candidates()

        while len(used) < len(self.graph.fragments) and time.perf_counter() < deadline:
            start_node = None
            for node in candidates:
                if any(f.id not in used for f in self.graph.neighbors(node)):
                    start_node = node
                    break
            if start_node is None:
                for frag in self.graph.fragments:
                    if frag.id not in used:
                        start_node = frag.start
                        break
            if start_node is None:
                break

            trail: list[Fragment] = []
            cur = start_node
            while True:
                edges = [frag for frag in self.graph.neighbors(cur) if frag.id not in used]
                if not edges:
                    break
                loops = [frag for frag in edges if frag.is_loop]
                if loops:
                    chosen = loops[0]
                else:
                    chosen = max(
                        edges,
                        key=lambda frag: (
                            sum(1 for edge in self.graph.neighbors(frag.end) if edge.id not in used),
                            self.rng.random(),
                        ),
                    )
                used.add(chosen.id)
                trail.append(chosen)
                cur = chosen.end

            if trail:
                trails.append(trail)

        return trails

    def _merge_trails(self, trails: list[list[Fragment]]) -> list[Fragment]:
        if not trails:
            return []
        ordered = sorted(trails, key=len, reverse=True)
        result = list(ordered[0])
        remaining = ordered[1:]

        progressed = True
        while remaining and progressed:
            progressed = False
            for i, trail in enumerate(remaining):
                if result[-1].end == trail[0].start:
                    result.extend(trail)
                    remaining.pop(i)
                    progressed = True
                    break
                if trail[-1].end == result[0].start:
                    result = trail + result
                    remaining.pop(i)
                    progressed = True
                    break
                if trail[0].start == trail[-1].end:
                    anchor = trail[0].start
                    for pos, frag in enumerate(result):
                        if frag.end == anchor:
                            result = result[: pos + 1] + trail + result[pos + 1 :]
                            remaining.pop(i)
                            progressed = True
                            break
                    if progressed:
                        break
        return result

    def _simulated_annealing(
        self,
        initial_path: list[Fragment],
        deadline: float,
    ) -> list[Fragment]:
        current = self._splice_unused_cycles(list(initial_path))
        best = list(current)

        temp_start = 4.0
        temp_end = 0.05
        step = 0

        while time.perf_counter() < deadline:
            step += 1
            if len(current) < 4:
                break

            progress = min(1.0, (step % 5000) / 5000.0)
            temp = temp_start * ((temp_end / temp_start) ** progress)

            cut = self.rng.randint(1, len(current) - 1)
            prefix = current[:cut]
            used_ids = {frag.id for frag in prefix}
            cur_node = prefix[-1].end

            ext: list[Fragment] = []
            while True:
                edges = [frag for frag in self.graph.neighbors(cur_node) if frag.id not in used_ids]
                if not edges:
                    break
                loops = [frag for frag in edges if frag.is_loop]
                if loops:
                    chosen = loops[0]
                elif self.rng.random() < 0.75:
                    chosen = max(
                        edges,
                        key=lambda frag: sum(
                            1 for edge in self.graph.neighbors(frag.end) if edge.id not in used_ids
                        ),
                    )
                else:
                    chosen = self.rng.choice(edges)
                used_ids.add(chosen.id)
                ext.append(chosen)
                cur_node = chosen.end

            candidate = self._splice_unused_cycles(prefix + ext)

            delta = len(candidate) - len(current)
            if delta >= 0 or self.rng.random() < (2.718281828 ** (delta / max(temp, 1e-6))):
                current = candidate
                if len(current) > len(best):
                    best = list(current)

        return best

    def _greedy_trail(self, start_node: str, *, prefer_random_tie: bool) -> list[Fragment]:
        used: set[int] = set()
        path: list[Fragment] = []
        current = start_node

        while True:
            edges = [f for f in self.graph.neighbors(current) if f.id not in used]
            if not edges:
                break

            # Спочатку забираємо петлі, щоб не втратити їх.
            loops = [f for f in edges if f.is_loop]
            if loops:
                chosen = loops[0]
            else:
                def score(frag: Fragment) -> tuple[int, int, float]:
                    nxt = frag.end
                    free_out = sum(1 for e in self.graph.neighbors(nxt) if e.id not in used)
                    free_in = sum(
                        1 for e in self.graph.fragments if e.end == nxt and e.id not in used
                    )
                    balance = free_out - free_in
                    jitter = self.rng.random() if prefer_random_tie else -float(frag.id)
                    return (free_out > 0, free_out + max(0, balance), jitter)

                chosen = max(edges, key=score)

            used.add(chosen.id)
            path.append(chosen)
            current = chosen.end

        return path

    def _splice_unused_cycles(self, path: list[Fragment]) -> list[Fragment]:
        """Вшиває невикористані замкнені цикли у спільні вершини наявного шляху."""
        if not path:
            return path

        result = list(path)
        used_ids = {f.id for f in result}

        changed = True
        while changed:
            changed = False
            # Індексуємо позиції вершин у поточному ланцюжку.
            node_positions: dict[str, list[int]] = defaultdict(list)
            for idx, frag in enumerate(result):
                node_positions[frag.start].append(idx)
                node_positions[frag.end].append(idx + 1)

            for node, positions in node_positions.items():
                cycle = self._find_cycle_from(node, used_ids)
                if not cycle:
                    continue

                insert_at = positions[0]
                result = result[:insert_at] + cycle + result[insert_at:]
                for frag in cycle:
                    used_ids.add(frag.id)
                changed = True
                break

        return result

    def _find_cycle_from(self, start_node: str, used_ids: set[int]) -> list[Fragment]:
        """Шукає нетривіальний замкнений цикл start_node -> ... -> start_node серед вільних ребер."""
        best_cycle: list[Fragment] = []
        local_used: set[int] = set()

        def dfs(node: str, stack: list[Fragment], depth: int) -> None:
            nonlocal best_cycle
            if depth > 25:
                return
            for frag in self.graph.neighbors(node):
                if frag.id in used_ids or frag.id in local_used:
                    continue
                local_used.add(frag.id)
                stack.append(frag)
                if frag.end == start_node:
                    if len(stack) > len(best_cycle):
                        best_cycle = list(stack)
                else:
                    dfs(frag.end, stack, depth + 1)
                stack.pop()
                local_used.remove(frag.id)

        dfs(start_node, [], 0)
        return best_cycle

    def _beam_search(self, start_nodes: list[str], deadline: float) -> list[Fragment]:
        # Стан: (path_list, used_mask_set, current_node)
        states: list[tuple[list[Fragment], set[int], str]] = [
            ([], set(), node) for node in start_nodes if self.graph.neighbors(node)
        ]
        best: list[Fragment] = []

        while states and time.perf_counter() < deadline:
            next_states: list[tuple[list[Fragment], set[int], str]] = []

            for path, used, node in states:
                if len(path) > len(best):
                    best = path
                edges = [f for f in self.graph.neighbors(node) if f.id not in used]
                if not edges:
                    continue

                # Беремо до 3 найкращих переходів на стан, щоб не вибухнув простір.
                ranked = sorted(
                    edges,
                    key=lambda f: (
                        f.is_loop,
                        sum(1 for e in self.graph.neighbors(f.end) if e.id not in used),
                        self.graph.stats.imbalance.get(f.end, 0),
                    ),
                    reverse=True,
                )[:3]

                for frag in ranked:
                    new_used = set(used)
                    new_used.add(frag.id)
                    next_states.append((path + [frag], new_used, frag.end))

            if not next_states:
                break

            # Ранжуємо стани за довжиною та потенціалом подальшого руху.
            next_states.sort(
                key=lambda s: (
                    len(s[0]),
                    sum(1 for e in self.graph.neighbors(s[2]) if e.id not in s[1]),
                ),
                reverse=True,
            )
            states = next_states[: self.beam_width]

        for path, _, _ in states:
            if len(path) > len(best):
                best = path
        return best

    def _dfs_from_node(
        self,
        *,
        start_node: str,
        budget: int,
        deadline: float,
        seed_best: int,
    ) -> tuple[list[Fragment], int, bool]:
        total = len(self.graph.fragments)
        visited = [False] * total
        current: list[Fragment] = []
        best: list[Fragment] = []
        visited_nodes = 0
        reached_cap = False

        def dfs(node: str) -> None:
            nonlocal best, visited_nodes, reached_cap
            if reached_cap:
                return
            if visited_nodes >= budget:
                reached_cap = True
                return
            if (visited_nodes & 1023) == 0 and time.perf_counter() >= deadline:
                reached_cap = True
                return

            visited_nodes += 1
            if len(current) > len(best):
                best = list(current)

            remaining_possible = len(current) + (total - len(current))
            if remaining_possible <= max(seed_best, len(best)):
                return

            available = [f for f in self.graph.neighbors(node) if not visited[f.id]]
            if not available:
                return

            available.sort(
                key=lambda f: (
                    not f.is_loop,
                    -sum(1 for e in self.graph.neighbors(f.end) if not visited[e.id]),
                    f.id,
                )
            )

            for frag in available:
                visited[frag.id] = True
                current.append(frag)
                dfs(frag.end)
                current.pop()
                visited[frag.id] = False
                if reached_cap:
                    return

        dfs(start_node)
        return best, visited_nodes, reached_cap