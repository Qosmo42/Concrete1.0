from collections import Counter
from functools import lru_cache
from itertools import combinations

# Price per book in cents for a group of `size` distinct titles.
_PRICE_PER_BOOK = {1: 800, 2: 760, 3: 720, 4: 640, 5: 600}


def total(basket):
    counts = tuple(sorted(Counter(basket).values(), reverse=True))
    # Pad to 5 titles (extra zeros are harmless) so state shape is stable.
    counts = counts + (0,) * (5 - len(counts))

    @lru_cache(maxsize=None)
    def best(state):
        # First title still present.
        first = next((i for i, c in enumerate(state) if c > 0), None)
        if first is None:
            return 0
        others = [i for i in range(first + 1, len(state)) if state[i] > 0]
        result = None
        for size in range(1, min(5, len(others) + 1) + 1):
            for combo in combinations(others, size - 1):
                new_state = list(state)
                new_state[first] -= 1
                for j in combo:
                    new_state[j] -= 1
                cost = size * _PRICE_PER_BOOK[size] + best(tuple(new_state))
                if result is None or cost < result:
                    result = cost
        return result

    return best(counts)
