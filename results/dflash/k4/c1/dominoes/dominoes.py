def can_chain(dominoes):
    if not dominoes:
        return []

    # Degree check: Eulerian circuit requires all even degrees.
    degree = {}
    for a, b in dominoes:
        degree[a] = degree.get(a, 0) + 1
        degree[b] = degree.get(b, 0) + 1
    if any(d % 2 for d in degree.values()):
        return None

    # Connectivity check (ignoring isolated vertices, none here).
    # BFS from first vertex using undirected edges.
    adj_vertices = {}
    for a, b in dominoes:
        adj_vertices.setdefault(a, set()).add(b)
        adj_vertices.setdefault(b, set()).add(a)
    start = dominoes[0][0]
    seen = {start}
    stack = [start]
    while stack:
        v = stack.pop()
        for nb in adj_vertices.get(v, ()):
            if nb not in seen:
                seen.add(nb)
                stack.append(nb)
    if seen != set(degree):
        return None

    # Hierholzer's algorithm.
    # adjacency: vertex -> list of edge indices
    adj = {v: [] for v in degree}
    for i, (a, b) in enumerate(dominoes):
        adj[a].append(i)
        if a != b:
            adj[b].append(i)
        # loop: single entry suffices; traversing it returns to same vertex

    used = [False] * len(dominoes)
    # Stack of (vertex, edge_index_used_to_arrive) ; edge_index -1 for start
    vertex_stack = [start]
    edge_stack = []
    circuit_edges = []  # edge indices in reverse order of traversal

    while vertex_stack:
        v = vertex_stack[-1]
        # Find an unused incident edge
        while adj[v] and used[adj[v][-1]]:
            adj[v].pop()
        if not adj[v]:
            vertex_stack.pop()
            if edge_stack:
                circuit_edges.append(edge_stack.pop())
        else:
            ei = adj[v].pop()
            used[ei] = True
            a, b = dominoes[ei]
            nxt = b if a == v else a
            vertex_stack.append(nxt)
            edge_stack.append(ei)

    if len(circuit_edges) != len(dominoes):
        return None

    circuit_edges.reverse()
    # Build oriented chain: start at `start`, orient each edge to match.
    chain = []
    current = start
    for ei in circuit_edges:
        a, b = dominoes[ei]
        if a == current:
            chain.append((a, b))
            current = b
        elif b == current:
            chain.append((b, a))
            current = a
        else:
            return None  # should not happen
    if current != start:
        return None
    return chain
