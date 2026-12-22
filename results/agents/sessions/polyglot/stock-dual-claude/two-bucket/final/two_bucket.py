from collections import deque
import math


def measure(bucket_one, bucket_two, goal, start_bucket):
    if start_bucket not in ("one", "two"):
        raise ValueError(f"Invalid start bucket: {start_bucket!r}")
    if goal < 0 or goal > max(bucket_one, bucket_two):
        raise ValueError(f"Goal {goal} is larger than both buckets or negative")
    if math.gcd(bucket_one, bucket_two) and goal % math.gcd(bucket_one, bucket_two) != 0:
        raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two}")

    def forbidden(state):
        a, b = state
        if start_bucket == "one":
            return a == 0 and b == bucket_two
        return a == bucket_one and b == 0

    def check(state, steps):
        a, b = state
        if a == goal:
            return (steps, "one", b)
        if b == goal:
            return (steps, "two", a)
        return None

    if start_bucket == "one":
        start = (bucket_one, 0)
    else:
        start = (0, bucket_two)

    if forbidden(start):
        raise ValueError("Starting state is forbidden")
    result = check(start, 1)
    if result:
        return result

    queue = deque([(start, 1)])
    visited = {start}

    while queue:
        (a, b), steps = queue.popleft()
        successors = [
            (bucket_one, b),  # fill one
            (a, bucket_two),  # fill two
            (0, b),           # empty one
            (a, 0),           # empty two
        ]
        # pour one -> two
        pour = min(a, bucket_two - b)
        successors.append((a - pour, b + pour))
        # pour two -> one
        pour = min(b, bucket_one - a)
        successors.append((a + pour, b - pour))

        for nxt in successors:
            if nxt == (a, b) or nxt in visited or forbidden(nxt):
                continue
            visited.add(nxt)
            result = check(nxt, steps + 1)
            if result:
                return result
            queue.append((nxt, steps + 1))

    raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two} starting with {start_bucket}")
