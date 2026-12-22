def can_chain(dominoes):
    if not dominoes:
        return []

    # Build multigraph: vertices are pip values, edges are dominoes.
    # adjacency[v] = list of (neighbor, edge_index)
    adjacency = {}
    degree = {}
    for idx, (a, b) in enumerate(dominoes):
        adjacency.setdefault(a, []).append((b, idx))
        adjacency.setdefault(b, []).append((a, idx))
        degree[a] = degree.get(a, 0) + 1
        degree[b] = degree.get(b, 0) + 1

    # Eulerian circuit requires all even degrees.
    if any(d % 2 for d in degree.values()):
        return None

    # Connectivity (ignoring isolated vertices, none here) over edges.
    start = dominoes[0][0]
    seen = {start}
    stack = [start]
    while stack:
        v = stack.pop()
        for nb, _ in adjacency[v]:
            if nb not in seen:
                seen.add(nb)
                stack.append(nb)
    if seen != set(adjacency):
        return None

    # Hierholzer's algorithm, tracking edge indices to handle duplicates.
    # Use per-vertex pointer into adjacency list.
    ptr = {v: 0 for v in adjacency}
    used = [False] * len(dominoes)

    # Iterative version producing vertex/edge circuit.
    # Stack of (vertex, incoming_edge_index)
    v_stack = [start]
    e_stack = []  # edge used to reach v_stack[-1], parallel to v_stack[1:]
    circuit_edges = []  # edge indices in reverse order of traversal

    while v_stack:
        v = v_stack[-1]
        # Find next unused edge from v
        while ptr[v] < len(adjacency[v]) and used[adjacency[v][ptr[v]][1]]:
            ptr[v] += 1
        if ptr[v] == len(adjacency[v]):
            v_stack.pop()
            if e_stack:
                circuit_edges.append(e_stack.pop())
        else:
            nb, eidx = adjacency[v][ptr[v]]
            ptr[v] += 1
            used[eidx] = True
            v_stack.append(nb)
            e_stack.append(eidx)

    if len(circuit_edges) != len(dominoes):
        return None

    circuit_edges.reverse()

    # Reconstruct oriented dominoes following the circuit.
    # Walk vertices: start at `start`, each edge goes to its other endpoint.
    chain = []
    current = start
    for eidx in circuit_edges:
        a, b = dominoes[eidx]
        if a == current:
            chain.append((a, b))
            current = b
        elif b == current:
            chain.append((b, a))
            current = a
        else:  # Should not happen for a valid circuit
            return None
    if current != start:
        return None
    return chain
