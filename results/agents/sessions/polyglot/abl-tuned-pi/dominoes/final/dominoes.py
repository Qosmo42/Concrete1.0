from collections import defaultdict, deque


def can_chain(dominoes):
    if not dominoes:
        return []

    # Normalize to tuples
    edges = [tuple(d) for d in dominoes]

    degree = defaultdict(int)
    adjacency = defaultdict(list)  # vertex -> list of (neighbor, edge_index)
    for idx, (a, b) in enumerate(edges):
        degree[a] += 1
        degree[b] += 1
        adjacency[a].append((b, idx))
        if a != b:
            adjacency[b].append((a, idx))
        # loop: only one entry needed; Hierholzer will handle via one entry
        # but need to mark used; single entry suffices

    # All degrees even (loop adds 2, so fine)
    if any(d % 2 != 0 for d in degree.values()):
        return None

    # Connectivity of vertices with degree > 0 (ignoring isolated)
    start = next(iter(degree))
    visited = set()
    stack = [start]
    while stack:
        v = stack.pop()
        if v in visited:
            continue
        visited.add(v)
        for nb, _ in adjacency[v]:
            if nb not in visited:
                stack.append(nb)
    if set(degree.keys()) != visited:
        return None

    # Hierholzer
    used = [False] * len(edges)
    # Use pointer index per vertex to avoid O(n^2) removal
    ptr = defaultdict(int)

    # We need adjacency as list; iterate via ptr
    vertex_stack = [start]
    edge_stack = []  # edge index used to reach vertex_stack[-1]
    circuit_vertices = []
    circuit_edges = []

    while vertex_stack:
        v = vertex_stack[-1]
        # Find unused edge
        while ptr[v] < len(adjacency[v]) and used[adjacency[v][ptr[v]][1]]:
            ptr[v] += 1
        if ptr[v] == len(adjacency[v]):
            circuit_vertices.append(vertex_stack.pop())
            if edge_stack:
                circuit_edges.append(edge_stack.pop())
        else:
            nb, idx = adjacency[v][ptr[v]]
            ptr[v] += 1
            if used[idx]:
                continue
            used[idx] = True
            vertex_stack.append(nb)
            edge_stack.append(idx)

    if len(circuit_edges) != len(edges):
        return None

    # circuit_edges is in reverse order of traversal; circuit_vertices reversed
    # Reconstruct dominoes in order: circuit_vertices reversed gives path.
    # circuit_edges reversed gives edges in path order.
    circuit_edges.reverse()
    # Build chain: for each edge in order, orient from current vertex to next.
    # Path vertices in order:
    path_vertices = circuit_vertices[::-1]
    # path_vertices length should be len(edges)+1
    chain = []
    for i, idx in enumerate(circuit_edges):
        a, b = edges[idx]
        cur = path_vertices[i]
        nxt = path_vertices[i + 1]
        if a == cur and b == nxt:
            chain.append((a, b))
        elif b == cur and a == nxt:
            chain.append((b, a))
        else:
            # Should not happen; fallback
            return None
    return chain
