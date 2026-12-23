"""Small engineering decisions with executable reference checks."""
import itertools
import random


def deliveries(seed):
    rng = random.Random(seed)
    events = [(key, version, rng.choice([True, False]))
              for key in range(16) for version in range(1, 7)]
    rng.shuffle(events)
    return events + rng.choices(events, k=32)


def replay(events):
    # Independent oracle: the highest version per key wins, including deletes.
    latest = {}
    for key, version, live in events:
        latest[key] = max(latest.get(key, (0, False)), (version, live))
    return sum(active for _, active in latest.values())


def incremental(events, retain_deletes=True):
    state = {}
    count = 0
    for key, version, live in events:
        previous, active = state.get(key, (0, False))
        if version > previous:
            count += int(live) - int(active)
            if live or retain_deletes:
                state[key] = version, live
            else:
                state.pop(key, None)
        yield count


def batches(requests, width):
    """Deduplicate within one read-only snapshot and restore request order."""
    store = {k: k*k for k in set(requests)}
    keys = list(store)
    cache = {}
    calls = 0
    for i in range(0, len(keys), width):
        calls += 1
        # Simulate an API returning each batch in reverse order.
        cache.update((k, store[k]) for k in reversed(keys[i:i+width]))
    return calls, [cache[k] for k in requests]


def schedule(jobs, optimal=False):
    """Two identical workers. Jobs cannot be split or preempted."""
    total = sum(jobs)
    if optimal:
        possible = {0}
        for job in jobs:
            possible |= {x + job for x in possible}
        return min(max(x, total-x) for x in possible)
    loads = [0, 0]
    for job in sorted(jobs, reverse=True):
        loads[loads.index(min(loads))] += job
    return max(loads)


def run():
    failures = 0
    for seed in range(100):
        events = deliveries(seed)
        expected = [replay(events[:i]) for i in range(1, len(events)+1)]
        if list(incremental(events)) != expected:
            raise ValueError(f'Count mismatch at seed {seed}')
        failures += list(incremental(events, False)) != expected
    n = len(events)
    print('Events: 100 streams, applications per stream', n*(n+1)//2, '->', n,
          'streams failing without tombstones', failures)
    for distinct in (8, 32, 128):
        requests = [i % distinct for i in range(128)]
        calls, answer = batches(requests, 16)
        if answer != [x*x for x in requests]:
            raise ValueError('Batch output changed')
        print('Reads:', distinct, 'unique keys, calls 128 ->', calls)
    wins = saved = 0
    for jobs in itertools.product(range(1, 6), repeat=5):
        old, new = schedule(jobs), schedule(jobs, True)
        if new > old:
            raise ValueError('Invalid optimum')
        wins += new < old
        saved += old-new
    print('Two workers: improvements in', wins, 'of 3125 ordered inputs, total units saved', saved)


if __name__ == '__main__':
    run()
