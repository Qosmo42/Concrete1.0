from collections import deque
import math


def measure(bucket_one, bucket_two, goal, start_bucket):
    if start_bucket not in ("one", "two"):
        raise ValueError(f"Invalid start bucket: {start_bucket!r}")
    if goal > max(bucket_one, bucket_two):
        raise ValueError(f"Goal {goal} is larger than both buckets.")
    if goal % math.gcd(bucket_one, bucket_two) != 0:
        raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two}.")

    def forbidden(state):
        x, y = state
        if start_bucket == "one":
            return x == 0 and y == bucket_two
        return x == bucket_one and y == 0

    def result(state, steps):
        x, y = state
        if x == goal:
            return (steps, "one", y)
        if y == goal:
            return (steps, "two", x)
        return None

    if start_bucket == "one":
        start = (bucket_one, 0)
    else:
        start = (0, bucket_two)

    r = result(start, 1)
    if r:
        return r

    visited = {start}
    queue = deque([(start, 1)])

    while queue:
        (x, y), steps = queue.popleft()
        neighbors = []
        # Fill
        neighbors.append((bucket_one, y))
        neighbors.append((x, bucket_two))
        # Empty
        neighbors.append((0, y))
        neighbors.append((x, 0))
        # Pour one -> two
        amt = min(x, bucket_two - y)
        neighbors.append((x - amt, y + amt))
        # Pour two -> one
        amt = min(y, bucket_one - x)
        neighbors.append((x + amt, y - amt))

        for ns in neighbors:
            if ns == (x, y) or ns in visited or forbidden(ns):
                continue
            visited.add(ns)
            r = result(ns, steps + 1)
            if r:
                return r
            queue.append((ns, steps + 1))

    raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two} starting with {start_bucket}.")
