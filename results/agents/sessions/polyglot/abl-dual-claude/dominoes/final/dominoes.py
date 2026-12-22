def can_chain(dominoes):
    if not dominoes:
        return []

    # Normalize to tuples, keep original edge identity via index.
    edges = [tuple(d) for d in dominoes]
    n = len(edges)

    degree = {}
    adj = {}  # vertex -> list of (neighbor, edge_id)
    for eid, (a, b) in enumerate(edges):
        degree[a] = degree.get(a, 0) + (2 if a == b else 1)
        degree[b] = degree.get(b, 0) + (0 if a == b else 1)
        adj.setdefault(a, []).append((b, eid))
        if a != b:
            adj.setdefault(b, []).append((a, eid))
        else:
            # Loop: add a second entry so it can be traversed once
            # (pop one entry, the other remains but will be skipped
            #  via used check; simpler: add only one entry)
            adj[a].pop()  # keep single entry for loop
            # Actually above pop removed the one added; re-add one
            adj[a].append((b, eid))

    if any(d % 2 != 0 for d in degree.values()):
        return None

    # Connectivity of vertices with nonzero degree (undirected).
    start = next(v for v, d in degree.items() if d > 0)
    seen = set()
    stack = [start]
    while stack:
        v = stack.pop()
        if v in seen:
            continue
        seen.add(v)
        for nb, _ in adj.get(v, []):
            if nb not in seen:
                stack.append(nb)
    if any(d > 0 and v not in seen for v, d in degree.items()):
        return None

    # Hierholzer's algorithm (iterative).
    used = [False] * n
    # Copy adjacency lists (pop from end)
    adj_work = {v: list(lst) for v, lst in adj.items()}

    vertex_stack = [start]
    edge_stack = []  # edge used to reach vertex_stack[-1]
    circuit_vertices = []

    while vertex_stack:
        v = vertex_stack[-1]
        # Find an unused incident edge
        while adj_work.get(v) and used[adj_work[v][-1][1]]:
            adj_work[v].pop()
        if not adj_work.get(v):
            circuit_vertices.append(v)
            vertex_stack.pop()
            if edge_stack:
                edge_stack.pop()
        else:
            nb, eid = adj_work[v].pop()
            used[eid] = True
            vertex_stack.append(nb)
            edge_stack.append(eid)

    if len(circuit_vertices) != n + 1:
        return None

    # circuit_vertices is in reverse order of traversal; reverse it.
    circuit_vertices.reverse()

    # Map undirected pair -> list of edge ids, to orient each step.
    pair_to_ids = {}
    for eid, (a, b) in enumerate(edges):
        pair_to_ids.setdefault((a, b), []).append(eid)
        if a != b:
            pair_to_ids.setdefault((b, a), []).append(eid)

    chain = []
    for i in range(len(circuit_vertices) - 1):
        a, b = circuit_vertices[i], circuit_vertices[i + 1]
        ids = pair_to_ids.get((a, b))
        if not ids:
            return None
        eid = ids.pop()
        # Orient as (a, b) regardless of original orientation.
        chain.append((a, b))

    return chain
