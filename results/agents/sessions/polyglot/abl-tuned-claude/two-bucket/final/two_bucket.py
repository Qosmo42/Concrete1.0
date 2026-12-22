from collections import deque
from math import gcd


def measure(bucket_one, bucket_two, goal, start_bucket):
    if start_bucket not in ("one", "two"):
        raise ValueError(f"Start bucket must be 'one' or 'two', got {start_bucket!r}.")
    if bucket_one <= 0 or bucket_two <= 0:
        raise ValueError("Bucket sizes must be positive.")
    if goal <= 0:
        raise ValueError("Goal must be positive.")
    if goal > max(bucket_one, bucket_two):
        raise ValueError(f"Goal {goal} is larger than both buckets ({bucket_one} and {bucket_two}).")
    if goal % gcd(bucket_one, bucket_two) != 0:
        raise ValueError(
            f"Goal {goal} cannot be measured with buckets of sizes {bucket_one} and {bucket_two}."
        )

    start_idx = 0 if start_bucket == "one" else 1
    caps = (bucket_one, bucket_two)
    initial = [0, 0]
    initial[start_idx] = caps[start_idx]
    initial = tuple(initial)

    def is_forbidden(state):
        return state[start_idx] == 0 and state[1 - start_idx] == caps[1 - start_idx]

    def check(state, steps):
        if state[0] == goal:
            return (steps, "one", state[1])
        if state[1] == goal:
            return (steps, "two", state[0])
        return None

    result = check(initial, 1)
    if result:
        return result
    if is_forbidden(initial):
        # Only possible if other bucket capacity is 0, already excluded.
        pass

    queue = deque([(initial, 1)])
    visited = {initial}

    while queue:
        (a, b), steps = queue.popleft()
        state = (a, b)
        successors = []

        # Fill bucket one
        if a < caps[0]:
            successors.append((caps[0], b))
        # Fill bucket two
        if b < caps[1]:
            successors.append((a, caps[1]))
        # Empty bucket one
        if a > 0:
            successors.append((0, b))
        # Empty bucket two
        if b > 0:
            successors.append((a, 0))
        # Pour one -> two
        if a > 0 and b < caps[1]:
            amt = min(a, caps[1] - b)
            successors.append((a - amt, b + amt))
        # Pour two -> one
        if b > 0 and a < caps[0]:
            amt = min(b, caps[0] - a)
            successors.append((a + amt, b - amt))

        for nxt in successors:
            if nxt in visited or is_forbidden(nxt):
                continue
            visited.add(nxt)
            result = check(nxt, steps + 1)
            if result:
                return result
            queue.append((nxt, steps + 1))

    raise ValueError(
        f"Goal {goal} cannot be measured with buckets of sizes {bucket_one} and {bucket_two}."
    )
