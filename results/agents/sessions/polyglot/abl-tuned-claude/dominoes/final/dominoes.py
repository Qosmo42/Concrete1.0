import sys
from collections import defaultdict, Counter


def can_chain(dominoes):
    if not dominoes:
        return []

    # Normalize to tuples
    dominoes = [tuple(d) for d in dominoes]

    degree = Counter()
    vertices = set()
    for a, b in dominoes:
        degree[a] += 1
        degree[b] += 1
        vertices.add(a)
        vertices.add(b)

    # Eulerian circuit requires all even degrees
    if any(d % 2 != 0 for d in degree.values()):
        return None

    # Connectivity (ignoring isolated vertices): BFS over edges
    adj_vertices = defaultdict(set)
    for a, b in dominoes:
        adj_vertices[a].add(b)
        adj_vertices[b].add(a)
    start = next(iter(vertices))
    seen = set()
    stack = [start]
    while stack:
        v = stack.pop()
        if v in seen:
            continue
        seen.add(v)
        stack.extend(adj_vertices[v] - seen)
    if seen != vertices:
        return None

    # Hierholzer's algorithm
    sys.setrecursionlimit(max(10000, len(dominoes) * 4 + 100))
    adj = defaultdict(list)
    for idx, (a, b) in enumerate(dominoes):
        adj[a].append((b, idx))
        adj[b].append((a, idx))

    circuit = []  # list of (from, to, idx) in reverse order

    def dfs(v):
        while adj[v]:
            to, idx = adj[v].pop()
            # Remove the reverse entry for this edge
            # Find and remove one occurrence of (v, idx) in adj[to]
            for i, (nbr, eidx) in enumerate(adj[to]):
                if eidx == idx:
                    del adj[to][i]
                    break
            dfs(to)
            circuit.append((v, to, idx))

    dfs(start)
    if len(circuit) != len(dominoes):
        return None

    circuit.reverse()
    # Orient each edge as traversed; consecutive should match by construction
    result = [(a, b) for a, b, _ in circuit]
    # Verify ends match (should hold for Eulerian circuit)
    if result and result[0][0] != result[-1][1]:
        return None
    return result
