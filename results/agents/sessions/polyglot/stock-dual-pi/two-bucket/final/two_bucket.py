from collections import deque
from math import gcd


def measure(bucket_one, bucket_two, goal, start_bucket):
    if start_bucket not in ("one", "two"):
        raise ValueError(f"Invalid start bucket: {start_bucket!r}")
    if bucket_one <= 0 or bucket_two <= 0:
        raise ValueError("Bucket sizes must be positive")
    if goal <= 0:
        raise ValueError("Goal must be positive")
    if goal > max(bucket_one, bucket_two):
        raise ValueError(f"Goal {goal} is larger than both buckets")
    if goal % gcd(bucket_one, bucket_two) != 0:
        raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two}")

    def forbidden(state):
        a, b = state
        if start_bucket == "one":
            return a == 0 and b == bucket_two
        return a == bucket_one and b == 0

    def result(state, steps):
        a, b = state
        if a == goal:
            return (steps, "one", b)
        return (steps, "two", a)

    # First action: fill starting bucket
    if start_bucket == "one":
        start_state = (bucket_one, 0)
    else:
        start_state = (0, bucket_two)

    if start_state[0] == goal or start_state[1] == goal:
        return result(start_state, 1)

    visited = {start_state}
    queue = deque([(start_state, 1)])

    while queue:
        (a, b), steps = queue.popleft()
        neighbors = [
            (bucket_one, b),  # fill one
            (a, bucket_two),  # fill two
            (0, b),           # empty one
            (a, 0),           # empty two
        ]
        # pour one -> two
        amt = min(a, bucket_two - b)
        neighbors.append((a - amt, b + amt))
        # pour two -> one
        amt = min(b, bucket_one - a)
        neighbors.append((a + amt, b - amt))

        for ns in neighbors:
            if ns == (a, b) or ns in visited or forbidden(ns):
                continue
            if ns[0] == goal or ns[1] == goal:
                return result(ns, steps + 1)
            visited.add(ns)
            queue.append((ns, steps + 1))

    raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two}")
