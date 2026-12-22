from collections import Counter

_RANKS = {
    "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9,
    "10": 10, "J": 11, "Q": 12, "K": 13, "A": 14,
}

def _straight_high(ranks):
    uniq = set(ranks)
    if len(uniq) != 5:
        return None
    if uniq == {14, 2, 3, 4, 5}:
        return 5
    if max(uniq) - min(uniq) == 4:
        return max(uniq)
    return None

def _key(hand):
    cards = hand.split()
    ranks = []
    suits = []
    for c in cards:
        ranks.append(_RANKS[c[:-1]])
        suits.append(c[-1])
    is_flush = len(set(suits)) == 1
    sh = _straight_high(ranks)
    is_straight = sh is not None
    if is_straight and is_flush:
        return (8, sh)
    counts = Counter(ranks)
    # groups sorted by count desc, then rank desc
    groups = sorted(counts.items(), key=lambda kv: (kv[1], kv[0]), reverse=True)
    if groups[0][1] == 4:
        return (7, groups[0][0], groups[1][0])
    if groups[0][1] == 3 and len(groups) > 1 and groups[1][1] == 2:
        return (6, groups[0][0], groups[1][0])
    if is_flush:
        return (5, tuple(sorted(ranks, reverse=True)))
    if is_straight:
        return (4, sh)
    if groups[0][1] == 3:
        kickers = tuple(sorted((r for r, c in counts.items() if c == 1), reverse=True))
        return (3, groups[0][0], kickers)
    if groups[0][1] == 2 and len(groups) > 1 and groups[1][1] == 2:
        pairs = sorted((r for r, c in counts.items() if c == 2), reverse=True)
        kicker = max(r for r, c in counts.items() if c == 1)
        return (2, pairs[0], pairs[1], kicker)
    if groups[0][1] == 2:
        kickers = tuple(sorted((r for r, c in counts.items() if c == 1), reverse=True))
        return (1, groups[0][0], kickers)
    return (0, tuple(sorted(ranks, reverse=True)))

def best_hands(hands):
    if not hands:
        return []
    keys = [_key(h) for h in hands]
    best = max(keys)
    return [h for h, k in zip(hands, keys) if k == best]
