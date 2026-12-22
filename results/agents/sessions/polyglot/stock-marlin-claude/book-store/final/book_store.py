from functools import lru_cache
from itertools import combinations

# Price per book in cents, and discount per group size.
PRICE = 800
DISCOUNT = {1: 0, 2: 5, 3: 10, 4: 20, 5: 25}


def _group_cost(size):
    return size * PRICE * (100 - DISCOUNT[size]) // 100


@lru_cache(maxsize=None)
def _min_cost(counts):
    # counts: sorted tuple (descending) of remaining copies per title.
    if not counts or counts[0] == 0:
        return 0
    # Only titles with copies available.
    available = [i for i, c in enumerate(counts) if c > 0]
    best = None
    # Try every non-empty subset of available titles as the next group.
    for size in range(1, len(available) + 1):
        for subset in combinations(available, size):
            new_counts = list(counts)
            for i in subset:
                new_counts[i] -= 1
            new_counts = tuple(sorted(new_counts, reverse=True))
            cost = _group_cost(size) + _min_cost(new_counts)
            if best is None or cost < best:
                best = cost
    return best


def total(basket):
    if not basket:
        return 0
    counts = [0] * 5
    for book in basket:
        counts[book - 1] += 1
    return _min_cost(tuple(sorted(counts, reverse=True)))
