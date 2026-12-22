def can_chain(dominoes):
    if not dominoes:
        return []

    adj = {}
    degree = {}
    for idx, (a, b) in enumerate(dominoes):
        adj.setdefault(a, []).append((b, idx))
        adj.setdefault(b, []).append((a, idx))
        degree[a] = degree.get(a, 0) + 1
        degree[b] = degree.get(b, 0) + 1

    if any(d % 2 != 0 for d in degree.values()):
        return None

    start = next(iter(degree))
    visited = set()
    stack = [start]
    while stack:
        v = stack.pop()
        if v in visited:
            continue
        visited.add(v)
        stack.extend(n for n, _ in adj[v])
    if visited != set(degree):
        return None

    used = [False] * len(dominoes)
    stack = [start]
    circuit = []
    while stack:
        v = stack[-1]
        # Find an unused incident edge.
        while adj[v] and used[adj[v][-1][1]]:
            adj[v].pop()
        if adj[v]:
            nxt, idx = adj[v].pop()
            used[idx] = True
            stack.append(nxt)
        else:
            circuit.append(stack.pop())
    circuit.reverse()

    if len(circuit) != len(dominoes) + 1:
        return None

    return [(circuit[i], circuit[i + 1]) for i in range(len(circuit) - 1)]
