def can_chain(dominoes):
    """
    Find a valid chain of dominoes where:
    - Adjacent dominoes have matching dots (right of one = left of next)
    - First and last dominoes have matching dots (forming a closed chain)
    - All input dominoes are used exactly once

    Returns a list of dominoes in chain order, or None if no valid chain exists.
    """
    if not dominoes:
        return []

    # Build adjacency structure: for each value, list of (neighbor, domino_index)
    from collections import defaultdict

    adjacency = defaultdict(list)
    for i, (a, b) in enumerate(dominoes):
        adjacency[a].append((b, i))
        adjacency[b].append((a, i))

    # Check degree conditions for Eulerian circuit
    # All vertices must have even degree
    for value in adjacency:
        if len(adjacency[value]) % 2 != 0:
            return None

    # Check connectivity: all edges must be in one connected component
    # Use BFS/DFS from any vertex that has edges
    visited_vertices = set()
    visited_edges = set()

    # Start from the first domino
    start_value = dominoes[0][0]
    stack = [start_value]

    while stack:
        current = stack.pop()
        if current in visited_vertices:
            continue
        visited_vertices.add(current)

        for neighbor, edge_idx in adjacency[current]:
            if edge_idx not in visited_edges:
                visited_edges.add(edge_idx)
                stack.append(neighbor)

    # All edges must be visited
    if len(visited_edges) != len(dominoes):
        return None

    # Find Eulerian circuit using Hierholzer's algorithm
    # Track which edges (dominoes) have been used
    used_edges = set()

    def find_eulerian_circuit(start):
        """Find Eulerian circuit starting from given vertex.

        Returns the sequence of domino indices in order, or None if
        not all edges could be used.
        """
        # Iterative Hierholzer to avoid recursion limits
        # Stack contains (vertex, edge_index_that_got_us_here)
        stack = [(start, None)]
        circuit_edges = []

        while stack:
            current_vertex, _ = stack[-1]
            # Find an unused edge from current vertex
            found_edge = False
            for neighbor, edge_idx in adjacency[current_vertex]:
                if edge_idx not in used_edges:
                    used_edges.add(edge_idx)
                    stack.append((neighbor, edge_idx))
                    found_edge = True
                    break

            if not found_edge:
                # No more edges from this vertex, add to circuit
                vertex, edge_idx = stack.pop()
                if edge_idx is not None:
                    circuit_edges.append(edge_idx)

        # Reverse to get the circuit in correct order
        circuit_edges.reverse()
        return circuit_edges

    # Find the Eulerian circuit
    circuit_edges = find_eulerian_circuit(start_value)

    # The circuit must use all dominoes
    if len(circuit_edges) != len(dominoes):
        return None

    # Convert circuit (sequence of edge indices) to dominoes
    # We need to orient each domino correctly based on the circuit
    result = []
    current_vertex = start_value

    for edge_idx in circuit_edges:
        a, b = dominoes[edge_idx]
        # The edge goes from current_vertex to some neighbor
        # We need to orient the domino so that the left side matches
        # current_vertex and the right side is the neighbor
        if a == current_vertex:
            result.append((a, b))
            current_vertex = b
        else:
            result.append((b, a))
            current_vertex = a

    return result