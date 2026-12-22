from collections import deque
import math


def measure(bucket_one, bucket_two, goal, start_bucket):
    if start_bucket not in ("one", "two"):
        raise ValueError(f"Start bucket must be 'one' or 'two', got {start_bucket!r}")
    if bucket_one <= 0 or bucket_two <= 0:
        raise ValueError("Bucket sizes must be positive")
    if goal <= 0:
        raise ValueError("Goal must be positive")
    if goal > max(bucket_one, bucket_two):
        raise ValueError(f"Goal {goal} is larger than both buckets")
    if goal % math.gcd(bucket_one, bucket_two) != 0:
        raise ValueError(f"Goal {goal} is not reachable with buckets {bucket_one} and {bucket_two}")

    start_cap = bucket_one if start_bucket == "one" else bucket_two
    # First action: fill starting bucket
    if start_bucket == "one":
        initial = (bucket_one, 0)
    else:
        initial = (0, bucket_two)

    def is_forbidden(state):
        a, b = state
        if start_bucket == "one":
            return a == 0 and b == bucket_two
        else:
            return b == 0 and a == bucket_one

    def check(state, steps):
        a, b = state
        if a == goal:
            return (steps, "one", b)
        if b == goal:
            return (steps, "two", a)
        return None

    if is_forbidden(initial):
        raise ValueError("Initial fill leads to forbidden state")
    result = check(initial, 1)
    if result:
        return result

    visited = {initial}
    queue = deque([(initial, 1)])

    def successors(state):
        a, b = state
        # fill one, fill two, empty one, empty two, pour one->two, pour two->one
        candidates = []
        candidates.append((bucket_one, b))  # fill one
        candidates.append((a, bucket_two))  # fill two
        candidates.append((0, b))  # empty one
        candidates.append((a, 0))  # empty two
        # pour one -> two
        transfer = min(a, bucket_two - b)
        candidates.append((a - transfer, b + transfer))
        # pour two -> one
        transfer = min(b, bucket_one - a)
        candidates.append((a + transfer, b - transfer))
        return candidates

    while queue:
        (a, b), steps = queue.popleft()
        for nxt in successors((a, b)):
            if nxt == (a, b) or nxt in visited or is_forbidden(nxt):
                continue
            visited.add(nxt)
            result = check(nxt, steps + 1)
            if result:
                return result
            queue.append((nxt, steps + 1))

    raise ValueError(f"Goal {goal} is not reachable with buckets {bucket_one} and {bucket_two}")
