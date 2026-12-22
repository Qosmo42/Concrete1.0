def can_chain(dominoes):
    if not dominoes:
        return []

    # Normalize to tuples
    edges = [tuple(d) for d in dominoes]
    n = len(edges)

    degree = {}
    adj = {}  # vertex -> list of edge indices
    for i, (a, b) in enumerate(edges):
        degree[a] = degree.get(a, 0) + 1
        degree[b] = degree.get(b, 0) + 1
        adj.setdefault(a, []).append(i)
        if b != a:
            adj.setdefault(b, []).append(i)
        else:
            # loop: add second entry so it can be traversed? 
            # One entry suffices if we mark used; but degree counts 2.
            # Keep single entry; traversal consumes it once.
            pass

    if any(d % 2 != 0 for d in degree.values()):
        return None

    # Connectivity (ignoring isolated vertices): BFS over vertices with degree>0
    start = edges[0][0]
    visited = set()
    stack = [start]
    visited.add(start)
    while stack:
        v = stack.pop()
        for ei in adj.get(v, []):
            a, b = edges[ei]
            nxt = b if a == v else a
            if nxt not in visited:
                visited.add(nxt)
                stack.append(nxt)
    if any(v not in visited for v in degree):
        return None

    # Hierholzer iterative
    used = [False] * n
    # stack of (vertex, incoming_edge_index)
    vstack = [start]
    estack = []  # parallel, edge used to reach vstack[-1]
    circuit_vertices = []
    circuit_edges = []  # edges in reverse order of traversal

    while vstack:
        v = vstack[-1]
        # find unused incident edge
        while adj.get(v) and used[adj[v][-1]]:
            adj[v].pop()
        if adj.get(v):
            ei = adj[v].pop()
            used[ei] = True
            a, b = edges[ei]
            nxt = b if a == v else a
            vstack.append(nxt)
            estack.append(ei)
        else:
            circuit_vertices.append(vstack.pop())
            if estack:
                circuit_edges.append(estack.pop())

    if len(circuit_edges) != n:
        return None

    circuit_edges.reverse()
    # circuit_edges now in traversal order from start; circuit_vertices reversed
    # Build oriented dominoes following circuit
    result = []
    current = start
    for ei in circuit_edges:
        a, b = edges[ei]
        if a == current:
            result.append((a, b))
            current = b
        elif b == current:
            result.append((b, a))
            current = a
        else:
            return None  # should not happen
    if current != start:
        return None
    return result
