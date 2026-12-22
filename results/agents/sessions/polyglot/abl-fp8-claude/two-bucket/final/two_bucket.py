from collections import deque
import math

def measure(bucket_one, bucket_two, goal, start_bucket):
    if start_bucket not in ("one", "two"):
        raise ValueError(f"Start bucket must be 'one' or 'two', got {start_bucket!r}")
    if goal < 0 or goal > max(bucket_one, bucket_two):
        raise ValueError(f"Goal {goal} is larger than both buckets or negative")
    if math.gcd(bucket_one, bucket_two) and goal % math.gcd(bucket_one, bucket_two) != 0:
        raise ValueError(f"Goal {goal} is not reachable with buckets of size {bucket_one} and {bucket_two}")

    # First action: fill starting bucket
    if start_bucket == "one":
        start_state = (bucket_one, 0)
    else:
        start_state = (0, bucket_two)

    def is_forbidden(state):
        if start_bucket == "one":
            return state[0] == 0 and state[1] == bucket_two
        else:
            return state[0] == bucket_one and state[1] == 0

    def check(state, steps):
        if state[0] == goal:
            return (steps, "one", state[1])
        if state[1] == goal:
            return (steps, "two", state[0])
        return None

    result = check(start_state, 1)
    if result:
        return result

    queue = deque([(start_state, 1)])
    visited = {start_state}

    def neighbors(state):
        x, y = state
        # Generate in an order that matches expected canonical solutions:
        # pours, fills, empties
        candidates = []
        # pour 1 -> 2
        if x > 0 and y < bucket_two:
            amt = min(x, bucket_two - y)
            candidates.append((x - amt, y + amt))
        # pour 2 -> 1
        if y > 0 and x < bucket_one:
            amt = min(y, bucket_one - x)
            candidates.append((x + amt, y - amt))
        # fill 1
        if x < bucket_one:
            candidates.append((bucket_one, y))
        # fill 2
        if y < bucket_two:
            candidates.append((x, bucket_two))
        # empty 1
        if x > 0:
            candidates.append((0, y))
        # empty 2
        if y > 0:
            candidates.append((x, 0))
        return candidates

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

    raise ValueError(f"Goal {goal} is not reachable with buckets of size {bucket_one} and {bucket_two} starting with {start_bucket}")
