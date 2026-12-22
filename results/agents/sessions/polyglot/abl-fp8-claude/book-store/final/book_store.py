from functools import lru_cache
from itertools import combinations

# Price per book in cents, by group size (number of distinct titles)
_PRICE = {0: 0, 1: 800, 2: 760, 3: 720, 4: 640, 5: 600}


def total(basket):
    counts = [0] * 5
    for book in basket:
        if 1 <= book <= 5:
            counts[book - 1] += 1
    # Sort descending; books are symmetric, so sorted counts are a canonical state.
    initial = tuple(sorted(counts, reverse=True))

    @lru_cache(maxsize=None)
    def best(state):
        # state: sorted descending tuple of remaining counts (length 5)
        if not any(state):
            return 0
        # Indices of titles still available
        available = [i for i, c in enumerate(state) if c > 0]
        result = None
        # Try every non-empty subset of available titles as the next group
        for size in range(1, len(available) + 1):
            for group in combinations(available, size):
                new_state = list(state)
                for i in group:
                    new_state[i] -= 1
                new_state = tuple(sorted(new_state, reverse=True))
                cost = size * _PRICE[size] + best(new_state)
                if result is None or cost < result:
                    result = cost
        return result

    return best(initial)
