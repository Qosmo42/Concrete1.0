from collections import Counter
from functools import lru_cache
from itertools import combinations

# Price per book in cents for a group of given size
PRICE = {1: 800, 2: 760, 3: 720, 4: 640, 5: 600}


def total(basket):
    counts = Counter(basket)
    # Sorted descending tuple; only relative counts matter
    initial = tuple(sorted(counts.values(), reverse=True))

    @lru_cache(maxsize=None)
    def best(state):
        # state: sorted descending tuple of remaining counts (zeros removed)
        if not state:
            return 0
        # Indices with books available
        available = list(range(len(state)))
        best_cost = None
        # Try every non-empty subset of distinct titles as a group
        for k in range(1, min(5, len(available)) + 1):
            for subset in combinations(available, k):
                new = list(state)
                for i in subset:
                    new[i] -= 1
                new = tuple(sorted((c for c in new if c > 0), reverse=True))
                cost = k * PRICE[k] + best(new)
                if best_cost is None or cost < best_cost:
                    best_cost = cost
        return best_cost

    return best(initial)
