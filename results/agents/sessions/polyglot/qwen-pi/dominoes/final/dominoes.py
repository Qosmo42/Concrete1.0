"""Compute a valid ordering (chain) for a given set of dominoes.

A chain is valid when the right half of every domino matches the left half of
the following domino, and the left half of the first domino matches the right
half of the last domino (i.e. the chain is closed / an Eulerian circuit).
"""

from collections import defaultdict


def can_chain(dominoes):
    """Return a valid chain of the given dominoes, or None if none exists.

    Each domino may be used at most once and may be flipped.  Returns an empty
    list for an empty input.
    """
    dominoes = [tuple(domino) for domino in dominoes]

    if not dominoes:
        return []

    # Build a multigraph: pip values are vertices, dominoes are edges.
    adjacency = defaultdict(list)
    for left, right in dominoes:
        adjacency[left].append(right)
        adjacency[right].append(left)

    # An Eulerian circuit exists only when every vertex has an even degree.
    if any(len(neighbors) % 2 for neighbors in adjacency.values()):
        return None

    # Hierholzer's algorithm, iteratively to avoid recursion limits.
    start = dominoes[0][0]
    stack = [start]
    path = []

    while stack:
        vertex = stack[-1]
        neighbors = adjacency[vertex]
        if neighbors:
            # Consume the edge (vertex -> neighbor) and continue from there.
            stack.append(neighbors.pop())
        else:
            path.append(stack.pop())

    # Hierholzer yields the circuit reversed.
    path.reverse()

    # Turn the vertex sequence back into dominoes.
    chain = [(first, second) for first, second in zip(path, path[1:])]

    if len(chain) != len(dominoes):
        return None

    return chain
