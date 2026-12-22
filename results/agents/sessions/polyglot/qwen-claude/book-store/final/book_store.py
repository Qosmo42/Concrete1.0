from functools import lru_cache

# Price of a single book, in cents.
PRICE = 800

# Discount rates for groups of 1..5 distinct books.
DISCOUNTS = {
    1: 0.00,
    2: 0.05,
    3: 0.10,
    4: 0.20,
    5: 0.25,
}


def _group_price(size):
    """Price in cents of a group containing `size` distinct books."""
    return int(round(size * PRICE * (1 - DISCOUNTS[size])))


def total(basket):
    """Return the total price in cents of `basket`, using the biggest discount.

    Uses dynamic programming over the multiset of book counts. The state is
    the sorted tuple of counts of each distinct title. From each state we
    try removing one group of each possible size (1..5 distinct titles),
    choosing the group sizes that minimizes the total price.
    """
    # Count the copies of each distinct title.
    counts = {}
    for book in basket:
        counts[book] = counts.get(book, 0) + 1

    # Sort counts descending so the state is canonical (order-independent).
    state = tuple(sorted(counts.values(), reverse=True))

    @lru_cache(maxsize=None)
    def min_price(s):
        if not s:
            return 0
        best = None
        # Try forming a group of each possible size (1..5 distinct titles).
        # A group of size k takes one copy from each of k distinct titles.
        # Since the state is sorted descending, we take from the first k
        # entries (the titles with the most copies remaining).
        for k in range(1, min(5, len(s)) + 1):
            new_s = list(s)
            for i in range(k):
                new_s[i] -= 1
            # Remove zeros and re-sort descending.
            new_s = tuple(sorted([x for x in new_s if x > 0], reverse=True))
            price = _group_price(k) + min_price(new_s)
            if best is None or price < best:
                best = price
        return best

    return min_price(state)