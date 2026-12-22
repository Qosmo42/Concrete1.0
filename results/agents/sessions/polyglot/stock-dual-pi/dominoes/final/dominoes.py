def can_chain(dominoes):
    if not dominoes:
        return []

    # Normalize to tuples
    edges = [tuple(d) for d in dominoes]
    n = len(edges)

    degree = {}
    adj_vertices = {}
    for a, b in edges:
        degree[a] = degree.get(a, 0) + (2 if a == b else 1)
        degree[b] = degree.get(b, 0) + (0 if a == b else 1)
        adj_vertices.setdefault(a, set()).add(b)
        adj_vertices.setdefault(b, set()).add(a)

    # All degrees even
    if any(d % 2 != 0 for d in degree.values()):
        return None

    # Connectivity (ignoring isolated vertices - none here)
    start = edges[0][0]
    visited = set()
    stack = [start]
    while stack:
        v = stack.pop()
        if v in visited:
            continue
        visited.add(v)
        stack.extend(adj_vertices.get(v, ()) - visited)
    if visited != set(degree.keys()):
        return None

    # Hierholzer
    adj = {v: [] for v in degree}
    for eid, (a, b) in enumerate(edges):
        adj[a].append((b, eid))
        if a != b:
            adj[b].append((a, eid))
        # loop: one entry is enough; traversing it returns to same vertex

    stack_v = [start]
    stack_e = []
    circuit_v = []
    circuit_e = []

    used = set()
    while stack_v:
        v = stack_v[-1]
        while adj[v] and adj[v][-1][1] in used:
            adj[v].pop()
        if adj[v]:
            to, eid = adj[v].pop()
            used.add(eid)
            stack_v.append(to)
            stack_e.append(eid)
        else:
            circuit_v.append(stack_v.pop())
            if stack_e:
                circuit_e.append(stack_e.pop())

    if len(circuit_e) != n:
        return None

    circuit_v.reverse()
    circuit_e.reverse()

    result = []
    for i, eid in enumerate(circuit_e):
        a, b = edges[eid]
        # Orient from circuit_v[i] to circuit_v[i+1]
        if circuit_v[i] == a and circuit_v[i + 1] == b:
            result.append((a, b))
        elif circuit_v[i] == b and circuit_v[i + 1] == a:
            result.append((b, a))
        else:
            # Should not happen
            return None
    return result
