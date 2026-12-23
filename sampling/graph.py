"""Index semantic edges and solve directed queries on a small in-memory graph."""

import json
from collections import defaultdict
from dataclasses import dataclass, replace
from pathlib import Path

DEFAULT_TRANSITIONS = json.loads(
    Path(__file__).with_name("transitions.json").read_text(encoding="utf-8")
)


@dataclass(frozen=True, order=True)
class Edge:
    subject: str
    predicate: str
    object: str
    article_id: str
    chunk_id: str
    quality: float = 1.0
    family: str = ""
    layer: str = ""
    topic: str = ""
    scene: str = ""

    @classmethod
    def parse(cls, data):
        if not isinstance(data, dict):
            raise TypeError("Each edge must be a JSON object")
        fields = {name: data[name] for name in cls.__annotations__ if name in data}
        edge = cls(**fields)
        if any(
            not isinstance(v, str) or not v.strip()
            for k, v in vars(edge).items()
            if k != "quality" and (k in REQUIRED or v != "")
        ):
            raise ValueError("Edge labels and identifiers must be nonempty strings")
        if type(edge.quality) not in (float, int) or not 0 <= edge.quality <= 1:
            raise ValueError("quality must be a number in [0, 1]")
        return edge

    @property
    def triple(self):
        return self.subject, self.predicate, self.object


REQUIRED = ("subject", "predicate", "object", "article_id", "chunk_id")
Branch = tuple[Edge, ...]
Proof = tuple[Branch, ...]


@dataclass
class Solution:
    endpoints: list[set[str]]
    path_counts: list[int]
    semantic_steps: set[int]
    nonexpanding: bool
    paths: set[tuple[str, ...]]

    @property
    def answers(self):
        return self.endpoints[-1]


class Graph:
    def __init__(self, data: dict, *, merge_aliases: bool = False):
        if not isinstance(data, dict) or not isinstance(data.get("edges"), list):
            raise TypeError("Expected a JSON object containing an edges array")
        self.aliases = data.get("aliases", {})
        if not isinstance(self.aliases, dict) or any(
            not isinstance(name, str) or not name.strip()
            for pair in self.aliases.items()
            for name in pair
        ):
            raise ValueError("aliases must map names to canonical names")
        self.transitions = {}
        for dim in ("topic", "scene"):
            key = dim + "_transitions"
            pairs = data.get(key, DEFAULT_TRANSITIONS[key])
            if not isinstance(pairs, list) or any(
                not isinstance(pair, list)
                or len(pair) != 2
                or any(not isinstance(label, str) or not label.strip() for label in pair)
                for pair in pairs
            ):
                raise ValueError(f"{dim}_transitions must contain pairs of labels")
            self.transitions[dim] = {tuple(pair) for pair in pairs}
        self.incoming = defaultdict(list)
        self.outgoing = defaultdict(list)
        self.support = defaultdict(set)
        self.surfaces = defaultdict(set)
        for label in self.aliases:
            self.surfaces[self.canonical(label)].add(label)
        edges = set()
        for record in data["edges"]:
            edge = Edge.parse(record)
            if merge_aliases:
                edge = self.normalize(edge)
            if edge.quality >= 0.60 and edge.subject != edge.object:
                edges.add(edge)
        for edge in sorted(edges, key=lambda e: (-e.quality, e)):
            self.incoming[edge.object].append(edge)
            self.outgoing[edge.subject].append(edge)
            self.support[edge.triple].add((edge.article_id, edge.chunk_id))
        self.node_count = len(self.incoming.keys() | self.outgoing.keys())

    def canonical(self, label):
        seen = set()
        while label in self.aliases and self.aliases[label] != label:
            if label in seen:
                raise ValueError("Cyclic alias mapping")
            seen.add(label)
            label = self.aliases[label]
        return label

    def normalize(self, edge):
        return replace(
            edge, subject=self.canonical(edge.subject), object=self.canonical(edge.object)
        )

    def adjacent(self, left, right):
        for dim, allowed in self.transitions.items():
            a, b = getattr(left, dim), getattr(right, dim)
            if a and b and a != b and (a, b) not in allowed:
                return False
        return True

    def connected(self, proof):
        for dim, allowed in self.transitions.items():
            labels = {getattr(edge, dim) for branch in proof for edge in branch} - {""}
            if len(labels) < 2:
                continue
            visited = {min(labels)}
            while True:
                neighbors = {
                    v for a, b in allowed if {a, b} <= labels and {a, b} & visited for v in (a, b)
                }
                if neighbors <= visited:
                    break
                visited.update(neighbors)
            if labels - visited:
                return False
        return True

    def solve(self, branch: Branch, wildcard: int | None = None) -> Solution:
        """Only the anchor and ordered predicates are visible to the solver."""
        paths = {(branch[0].subject,)}
        result = Solution([], [], set(), True, paths)
        prev_counts = (max(2, len(self.support)), max(2, self.node_count))
        for pos, query in enumerate(branch):
            paths = set()
            for path in result.paths:
                for edge in self.outgoing.get(path[-1], ()):
                    if pos != wildcard and query.predicate != edge.predicate:
                        continue
                    if edge.object not in path:
                        paths.add((*path, edge.object))
                        # A truncated traversal cannot certify uniqueness.
                        if len(paths) > 50_000:
                            raise ValueError("Query exceeds 50,000 candidate paths")
            ends = {path[-1] for path in paths}
            result.paths = paths
            result.path_counts.append(len(paths))
            result.endpoints.append(ends)
            if len(paths) < prev_counts[0] and len(ends) < prev_counts[1] and paths:
                result.semantic_steps.add(pos)
            if len(paths) > prev_counts[0] or len(ends) > prev_counts[1] or not paths:
                result.nonexpanding = False
            prev_counts = len(paths), len(ends)
        return result
