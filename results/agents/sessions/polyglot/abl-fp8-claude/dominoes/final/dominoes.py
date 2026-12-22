def can_chain(dominoes):
    if not dominoes:
        return []

    # Degree check: every vertex must have even degree (loops count twice).
    degree = {}
    for a, b in dominoes:
        degree[a] = degree.get(a, 0) + 1
        degree[b] = degree.get(b, 0) + 1
    if any(d % 2 for d in degree.values()):
        return None

    # Connectivity check (ignoring isolated vertices, which don't exist here).
    # BFS over vertices using dominoes as edges.
    adj_vertices = {}
    for a, b in dominoes:
        adj_vertices.setdefault(a, set()).add(b)
        adj_vertices.setdefault(b, set()).add(a)
    start = next(iter(adj_vertices))
    seen = {start}
    stack = [start]
    while stack:
        v = stack.pop()
        for nb in adj_vertices[v]:
            if nb not in seen:
                seen.add(nb)
                stack.append(nb)
    if seen != set(adj_vertices):
        return None

    # Hierholzer's algorithm on multigraph.
    # adjacency: vertex -> list of (neighbor, edge_index)
    adj = {v: [] for v in degree}
    for i, (a, b) in enumerate(dominoes):
        adj[a].append((b, i))
        adj[b].append((a, i))

    used = [False] * len(dominoes)
    # Stack of (vertex, edge_index_used_to_get_here, domino_as_oriented)
    # Simpler: iterative Hierholzer tracking vertices and edge indices.
    vertex_stack = [start]
    edge_stack = []  # edge index used to reach vertex_stack[-1]
    circuit_edges = []  # edge indices in reverse order of traversal

    while vertex_stack:
        v = vertex_stack[-1]
        # Find unused incident edge
        while adj[v] and used[adj[v][-1][1]]:
            adj[v].pop()
        if not adj[v]:
            vertex_stack.pop()
            if edge_stack:
                circuit_edges.append(edge_stack.pop())
        else:
            nb, ei = adj[v].pop()
            used[ei] = True
            vertex_stack.append(nb)
            edge_stack.append(ei)

    if len(circuit_edges) != len(dominoes):
        return None

    circuit_edges.reverse()

    # Orient edges along the circuit. Reconstruct vertex sequence:
    # start at `start`, follow each edge to the other endpoint.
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
