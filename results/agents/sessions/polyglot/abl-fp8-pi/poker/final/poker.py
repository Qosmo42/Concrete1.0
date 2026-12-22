from collections import Counter

_RANKS = {
    "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9,
    "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14,
}

def _score(hand):
    cards = hand.split()
    ranks = []
    suits = []
    for c in cards:
        ranks.append(_RANKS[c[:-1]])
        suits.append(c[-1])
    is_flush = len(set(suits)) == 1
    uniq = sorted(set(ranks))
    straight_high = None
    if len(uniq) == 5:
        if uniq[-1] - uniq[0] == 4:
            straight_high = uniq[-1]
        elif uniq == [2, 3, 4, 5, 14]:
            straight_high = 5
    counts = Counter(ranks)
    # groups sorted by count desc, then rank desc
    groups = sorted(counts.items(), key=lambda kv: (kv[1], kv[0]), reverse=True)
    pattern = tuple(c for _, c in groups)
    if straight_high and is_flush:
        return (9, straight_high)
    if pattern == (4, 1):
        return (8, tuple(r for r, _ in groups))
    if pattern == (3, 2):
        return (7, tuple(r for r, _ in groups))
    if is_flush:
        return (6, tuple(sorted(ranks, reverse=True)))
    if straight_high:
        return (5, straight_high)
    if pattern == (3, 1, 1):
        return (4, tuple(r for r, _ in groups))
    if pattern == (2, 2, 1):
        return (3, tuple(r for r, _ in groups))
    if pattern == (2, 1, 1, 1):
        return (2, tuple(r for r, _ in groups))
    return (1, tuple(sorted(ranks, reverse=True)))

def best_hands(hands):
    if not hands:
        return []
    scores = [_score(h) for h in hands]
    best = max(scores)
    return [h for h, s in zip(hands, scores) if s == best]
