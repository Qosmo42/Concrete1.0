from functools import lru_cache
from itertools import combinations

# Price per book in cents, by group size (distinct titles in the group).
_PRICE = {1: 800, 2: 760, 3: 720, 4: 640, 5: 600}


def total(basket):
    counts = [0] * 5
    for book in basket:
        counts[book - 1] += 1
    # Titles are symmetric, so sort counts descending for memoization.
    return _min_cost(tuple(sorted(counts, reverse=True)))


@lru_cache(maxsize=None)
def _min_cost(counts):
    # counts: sorted descending tuple of remaining copies per title.
    if not counts or not any(counts):
        return 0
    available = [i for i, c in enumerate(counts) if c > 0]
    best = None
    seen = set()
    for size in range(1, len(available) + 1):
        for group in combinations(available, size):
            remaining = list(counts)
            for i in group:
                remaining[i] -= 1
            key = tuple(sorted(remaining, reverse=True))
            if key in seen:
                continue
            seen.add(key)
            cost = size * _PRICE[size] + _min_cost(key)
            if best is None or cost < best:
                best = cost
    return best
