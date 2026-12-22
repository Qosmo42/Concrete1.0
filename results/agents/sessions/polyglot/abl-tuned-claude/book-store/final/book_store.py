from collections import Counter
from functools import lru_cache
from itertools import combinations

# Price in cents for a group of k distinct books.
_GROUP_PRICE = {0: 0, 1: 800, 2: 1520, 3: 2160, 4: 2560, 5: 3000}


def total(basket):
    counts = Counter(basket)
    # Only the multiset of counts matters (titles are symmetric).
    initial = tuple(sorted(counts.values(), reverse=True))

    @lru_cache(maxsize=None)
    def best(state):
        # state: sorted-descending tuple of remaining counts (zeros stripped).
        if not state:
            return 0
        # Any optimal grouping has a group containing the first (most
        # frequent) title, so only consider groups including index 0.
        others = list(range(1, len(state)))
        best_cost = None
        for r in range(0, len(others) + 1):
            for combo in combinations(others, r):
                group = (0,) + combo
                new_state = list(state)
                for i in group:
                    new_state[i] -= 1
                new_state = tuple(sorted((c for c in new_state if c > 0), reverse=True))
                cost = _GROUP_PRICE[len(group)] + best(new_state)
                if best_cost is None or cost < best_cost:
                    best_cost = cost
        return best_cost

    return best(initial)
