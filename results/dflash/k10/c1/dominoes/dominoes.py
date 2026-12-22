def can_chain(dominoes):
    if not dominoes:
        return []

    # Build multigraph: vertices are pip values, edges are dominoes.
    degree = {}
    adjacency = {}  # vertex -> list of neighbor vertices (one entry per edge end)
    for a, b in dominoes:
        degree[a] = degree.get(a, 0) + (2 if a == b else 1)
        degree[b] = degree.get(b, 0) + (0 if a == b else 1)
        adjacency.setdefault(a, []).append(b)
        if a != b:
            adjacency.setdefault(b, []).append(a)
        else:
            adjacency.setdefault(a, []).append(a)

    if any(d % 2 for d in degree.values()):
        return None

    # All vertices with nonzero degree must be in one connected component
    # (loops don't connect distinct vertices, but they don't disconnect either).
    start = next(iter(degree))
    seen = {start}
    stack = [start]
    while stack:
        v = stack.pop()
        for nb in adjacency.get(v, []):
            if nb not in seen:
                seen.add(nb)
                stack.append(nb)
    if seen != set(degree):
        return None

    # Hierholzer's algorithm (iterative) for an Eulerian circuit.
    # Work on a copy of adjacency; pop edges as we traverse them.
    adj = {v: list(nbs) for v, nbs in adjacency.items()}
    vertex_stack = [start]
    circuit = []
    while vertex_stack:
        v = vertex_stack[-1]
        if adj.get(v):
            nb = adj[v].pop()
            # Remove the matching reverse entry (for loops, the entry
            # just popped was the only one for this traversal step;
            # a loop contributes two entries, one consumed above).
            if nb != v:
                adj[nb].remove(v)
            else:
                # Loop: remove the second entry for this loop.
                adj[v].remove(v)
            vertex_stack.append(nb)
        else:
            circuit.append(vertex_stack.pop())
    circuit.reverse()

    if len(circuit) != len(dominoes) + 1:
        return None

    return [(circuit[i], circuit[i + 1]) for i in range(len(circuit) - 1)]
