from collections import Counter
from functools import lru_cache

# Price of a single book, in cents.
BOOK_PRICE = 800

# Discount rates (as a fraction of the list price) for a group of N
# distinct books.
DISCOUNTS = {
    1: 0.00,
    2: 0.05,
    3: 0.10,
    4: 0.20,
    5: 0.25,
}


def _group_price(size):
    """Total price, in cents, of a group of `size` distinct books."""
    return round(size * BOOK_PRICE * (1 - DISCOUNTS[size]))


def total(basket):
    """Return the total price, in cents, of the given basket of books.

    The books are split into groups of distinct titles so that the
    overall discount is maximised.  A greedy "largest group first"
    strategy is *not* optimal -- for example [1, 1, 2, 2, 3, 3, 4, 5]
    is cheaper as two groups of four than as a group of five plus a
    group of three -- so the cheapest split is found by dynamic
    programming over the multiset of remaining copies.
    """
    counts = Counter(basket)
    if not counts:
        return 0

    # Normalise the basket to a sorted tuple of per-title counts, so that
    # equivalent baskets share the same memoised search.
    state = tuple(sorted(counts.values(), reverse=True))

    @lru_cache(maxsize=None)
    def cheapest(remaining):
        """Cheapest price for a basket described by the counts `remaining`."""
        if not any(remaining):
            return 0

        # A group of `size` books must contain `size` distinct titles, so it
        # can take at most one copy from each title that still has copies.
        available = sum(1 for count in remaining if count > 0)

        best = None
        for size in range(min(available, 5), 0, -1):
            # Take one copy from the `size` titles holding the most copies.
            # Since `remaining` is sorted descending, those are the first
            # `size` entries; taking from any other equally-sized set of
            # titles yields an equivalent state by symmetry.  The result is
            # re-sorted so that the invariant "sorted descending" holds for
            # every state, which keeps equivalent states merged in the cache
            # and guarantees the counts never go negative.
            reduced = tuple(
                sorted(
                    (count - 1 if index < size else count
                     for index, count in enumerate(remaining)),
                    reverse=True,
                )
            )
            price = _group_price(size) + cheapest(reduced)
            if best is None or price < best:
                best = price
        return best

    try:
        return cheapest(state)
    finally:
        cheapest.cache_clear()
