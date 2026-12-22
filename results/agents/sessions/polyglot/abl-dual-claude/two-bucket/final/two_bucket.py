from collections import deque
import math


def measure(bucket_one, bucket_two, goal, start_bucket):
    if start_bucket not in ("one", "two"):
        raise ValueError(f"Invalid start bucket: {start_bucket!r}; expected 'one' or 'two'")
    if bucket_one <= 0 or bucket_two <= 0:
        raise ValueError("Bucket sizes must be positive")
    if goal <= 0:
        raise ValueError("Goal must be positive")
    if goal > max(bucket_one, bucket_two):
        raise ValueError(f"Goal {goal} is larger than both buckets ({bucket_one} and {bucket_two})")
    if goal % math.gcd(bucket_one, bucket_two) != 0:
        raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two}")

    def is_forbidden(state):
        one, two = state
        if start_bucket == "one":
            return one == 0 and two == bucket_two
        else:
            return one == bucket_one and two == 0

    def goal_result(state, steps):
        one, two = state
        if one == goal:
            return (steps, "one", two)
        if two == goal:
            return (steps, "two", one)
        return None

    # First action: fill starting bucket
    if start_bucket == "one":
        start_state = (bucket_one, 0)
    else:
        start_state = (0, bucket_two)

    result = goal_result(start_state, 1)
    if result:
        return result

    visited = {start_state}
    queue = deque([(start_state, 1)])

    while queue:
        (one, two), steps = queue.popleft()
        neighbors = []

        # Fill bucket one
        if one != bucket_one:
            neighbors.append((bucket_one, two))
        # Fill bucket two
        if two != bucket_two:
            neighbors.append((one, bucket_two))
        # Empty bucket one
        if one != 0:
            neighbors.append((0, two))
        # Empty bucket two
        if two != 0:
            neighbors.append((one, 0))
        # Pour one -> two
        if one > 0 and two < bucket_two:
            amount = min(one, bucket_two - two)
            neighbors.append((one - amount, two + amount))
        # Pour two -> one
        if two > 0 and one < bucket_one:
            amount = min(two, bucket_one - one)
            neighbors.append((one + amount, two - amount))

        for state in neighbors:
            if state in visited or is_forbidden(state):
                continue
            visited.add(state)
            result = goal_result(state, steps + 1)
            if result:
                return result
            queue.append((state, steps + 1))

    raise ValueError(f"Goal {goal} is not reachable with buckets of sizes {bucket_one} and {bucket_two}")
