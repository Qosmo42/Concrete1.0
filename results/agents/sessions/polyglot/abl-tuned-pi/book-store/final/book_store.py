from functools import lru_cache
from itertools import combinations

# Price in cents per book for a group of distinct titles of that size.
_PRICE = {1: 800, 2: 760, 3: 720, 4: 640, 5: 600}


def total(basket):
    counts = [0] * 5
    for book in basket:
        if 1 <= book <= 5:
            counts[book - 1] += 1
        else:
            # Unexpected title: treat as its own distinct title if possible.
            # Fall back to counting it separately via a generic path.
            pass
    # If there were titles outside 1..5, handle generically by counting all.
    if len(set(basket)) > 5 or any(not (1 <= b <= 5) for b in basket):
        from collections import Counter
        state = tuple(sorted(Counter(basket).values(), reverse=True))
        return _min_cost(state)

    return _min_cost(tuple(sorted(counts, reverse=True)))


@lru_cache(maxsize=None)
def _min_cost(state):
    # state: sorted descending tuple of remaining counts per distinct title.
    if not any(state):
        return 0
    # Only titles with copies left can be used.
    available = [i for i, c in enumerate(state) if c > 0]
    best = None
    # Try every non-empty subset of available titles as one group.
    for r in range(1, min(5, len(available)) + 1):
        for subset in combinations(available, r):
            nxt = list(state)
            for i in subset:
                nxt[i] -= 1
            nxt_t = tuple(sorted(nxt, reverse=True))
            cost = r * _PRICE[r] + _min_cost(nxt_t)
            if best is None or cost < best:
                best = cost
    return best
