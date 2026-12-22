from collections import defaultdict


def can_chain(dominoes):
    if not dominoes:
        return []

    edges = [tuple(d) for d in dominoes]
    n = len(edges)

    degree = {}
    vertices = set()
    for a, b in edges:
        vertices.add(a)
        vertices.add(b)
        degree[a] = degree.get(a, 0) + 1
        degree[b] = degree.get(b, 0) + 1
    if any(d % 2 != 0 for d in degree.values()):
        return None

    adj_conn = {v: set() for v in vertices}
    for a, b in edges:
        adj_conn[a].add(b)
        adj_conn[b].add(a)
    start = next(iter(vertices))
    seen = set()
    stack = [start]
    while stack:
        v = stack.pop()
        if v in seen:
            continue
        seen.add(v)
        stack.extend(adj_conn[v] - seen)
    if seen != vertices:
        return None

    adj = defaultdict(list)
    for i, (a, b) in enumerate(edges):
        adj[a].append((b, i))
        adj[b].append((a, i))

    used = set()
    vertex_stack = [start]
    edge_stack = []
    circuit_edges = []

    while vertex_stack:
        v = vertex_stack[-1]
        found = None
        while adj[v]:
            nb, ei = adj[v].pop()
            if ei not in used:
                found = (nb, ei)
                break
        if found is None:
            vertex_stack.pop()
            if edge_stack:
                circuit_edges.append(edge_stack.pop())
        else:
            nb, ei = found
            used.add(ei)
            vertex_stack.append(nb)
            edge_stack.append(ei)

    if len(circuit_edges) != n:
        return None

    circuit_edges.reverse()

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
            return None
    if current != start:
        return None
    return result
