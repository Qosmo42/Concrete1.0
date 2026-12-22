def can_chain(dominoes):
    if not dominoes:
        return []

    # Degree check: Eulerian circuit requires all vertices even degree.
    # Loops contribute 2 to degree.
    degree = {}
    for a, b in dominoes:
        degree[a] = degree.get(a, 0) + 1
        degree[b] = degree.get(b, 0) + 1
    if any(d % 2 for d in degree.values()):
        return None

    # Connectivity check (ignoring isolated vertices - none here since
    # every vertex appears in an edge): all edges in one component.
    adj_vertices = {v: set() for v in degree}
    for a, b in dominoes:
        adj_vertices[a].add(b)
        adj_vertices[b].add(a)
    start = next(iter(degree))
    seen = set()
    stack = [start]
    while stack:
        v = stack.pop()
        if v in seen:
            continue
        seen.add(v)
        stack.extend(adj_vertices[v] - seen)
    if seen != set(degree):
        return None

    # Hierholzer's algorithm on multigraph.
    # adjacency: vertex -> list of (neighbor, edge_index)
    from collections import defaultdict
    adj = defaultdict(list)
    for i, (a, b) in enumerate(dominoes):
        adj[a].append((b, i))
        adj[b].append((a, i))

    used = [False] * len(dominoes)
    # Stack of (vertex, incoming_edge_index, incoming_from_vertex)
    # We track path of vertices and edges.
    vertex_stack = [start]
    edge_stack = []  # edge used to reach vertex_stack[-1], parallel
    circuit_vertices = []
    circuit_edges = []  # (edge_index, from_vertex, to_vertex)

    while vertex_stack:
        v = vertex_stack[-1]
        # Find unused incident edge
        while adj[v] and used[adj[v][-1][1]]:
            adj[v].pop()
        if adj[v]:
            to, idx = adj[v].pop()
            used[idx] = True
            vertex_stack.append(to)
            edge_stack.append((idx, v, to))
        else:
            circuit_vertices.append(vertex_stack.pop())
            if edge_stack:
                circuit_edges.append(edge_stack.pop())

    circuit_edges.reverse()
    # circuit_edges now in traversal order from start.
    # Verify length
    if len(circuit_edges) != len(dominoes):
        return None

    result = []
    for idx, frm, to in circuit_edges:
        result.append((frm, to))
    return result
