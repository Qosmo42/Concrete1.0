from functools import lru_cache
from itertools import combinations

# Price per book in cents for a group of distinct titles of this size.
_PRICE = {1: 800, 2: 760, 3: 720, 4: 640, 5: 600}


def total(basket):
    counts = [0] * 5
    for book in basket:
        counts[book - 1] += 1
    counts.sort(reverse=True)
    return _min_cost(tuple(counts))


@lru_cache(maxsize=None)
def _min_cost(counts):
    # counts: sorted descending tuple of remaining copies per title.
    if not any(counts):
        return 0
    available = [i for i, c in enumerate(counts) if c > 0]
    best = None
    # Try every group: choose k distinct available titles.
    for k in range(1, min(5, len(available)) + 1):
        for group in combinations(available, k):
            new_counts = list(counts)
            for i in group:
                new_counts[i] -= 1
            new_counts.sort(reverse=True)
            cost = k * _PRICE[k] + _min_cost(tuple(new_counts))
            if best is None or cost < best:
                best = cost
    return best
