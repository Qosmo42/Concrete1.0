from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Fragment:
    """Один 6-значний фрагмент пазла, який у графі виступає орієнтованим ребром."""

    id: int
    raw: str
    start: str
    end: str

    @property
    def is_loop(self) -> bool:
        return self.start == self.end


@dataclass(frozen=True)
class GraphStats:
    """Базова діагностика графа стиків (00..99)."""

    node_count: int
    edge_count: int
    in_deg: dict[str, int]
    out_deg: dict[str, int]
    imbalance: dict[str, int]  # out_deg - in_deg


@dataclass(frozen=True)
class SolveResult:
    """Результат пошуку найдовшого ланцюжка фрагментів."""

    path: tuple[Fragment, ...]
    chain: str
    elapsed_sec: float
    total_fragments: int
    is_complete_heuristic: bool = False
    visited_nodes: int = 0
    hit_limit: bool = False

    @property
    def used_count(self) -> int:
        return len(self.path)

    @property
    def coverage(self) -> float:
        if self.total_fragments == 0:
            return 0.0
        return self.used_count / self.total_fragments
