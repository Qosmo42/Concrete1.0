from collections import deque
import math

def measure(bucket_one, bucket_two, goal, start_bucket):
    if start_bucket not in ("one", "two"):
        raise ValueError(f"Invalid start bucket: {start_bucket!r}, expected 'one' or 'two'")
    if goal < 0 or goal > max(bucket_one, bucket_two):
        raise ValueError(f"Goal {goal} is larger than both buckets ({bucket_one} and {bucket_two}) or negative")
    if math.gcd(bucket_one, bucket_two) and goal % math.gcd(bucket_one, bucket_two) != 0:
        raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two}")

    # First action: fill starting bucket
    if start_bucket == "one":
        start_state = (bucket_one, 0)
    else:
        start_state = (0, bucket_two)

    def is_forbidden(state):
        a, b = state
        if start_bucket == "one":
            return a == 0 and b == bucket_two
        else:
            return a == bucket_one and b == 0

    def check(state, steps):
        a, b = state
        if a == goal or b == goal:
            if a == goal:
                return (steps, "one", b)
            else:
                return (steps, "two", a)
        return None

    result = check(start_state, 1)
    if result:
        return result

    queue = deque([(start_state, 1)])
    visited = {start_state}

    def neighbors(state):
        a, b = state
        # fill
        yield (bucket_one, b)
        yield (a, bucket_two)
        # empty
        yield (0, b)
        yield (a, 0)
        # pour 1 -> 2
        amt = min(a, bucket_two - b)
        if amt > 0:
            yield (a - amt, b + amt)
        # pour 2 -> 1
        amt = min(b, bucket_one - a)
        if amt > 0:
            yield (a + amt, b - amt)

    while queue:
        state, steps = queue.popleft()
        for nxt in neighbors(state):
            if nxt == state or nxt in visited or is_forbidden(nxt):
                continue
            visited.add(nxt)
            result = check(nxt, steps + 1)
            if result:
                return result
            queue.append((nxt, steps + 1))

    raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two} starting with {start_bucket}")
