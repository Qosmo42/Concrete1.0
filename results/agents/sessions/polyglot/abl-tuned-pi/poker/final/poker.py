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
    unique = sorted(set(ranks))
    is_straight = False
    straight_high = None
    if len(unique) == 5:
        if unique[-1] - unique[0] == 4:
            is_straight = True
            straight_high = unique[-1]
        elif unique == [2, 3, 4, 5, 14]:
            is_straight = True
            straight_high = 5
    counts = Counter(ranks)
    # groups sorted by count desc, then rank desc
    groups = sorted(counts.items(), key=lambda kv: (kv[1], kv[0]), reverse=True)
    group_ranks = tuple(rank for rank, _ in groups)
    if is_straight and is_flush:
        return (9, straight_high)
    if groups[0][1] == 4:
        return (8, group_ranks)
    if groups[0][1] == 3 and groups[1][1] == 2:
        return (7, group_ranks)
    if is_flush:
        return (6, tuple(sorted(ranks, reverse=True)))
    if is_straight:
        return (5, straight_high)
    if groups[0][1] == 3:
        return (4, group_ranks)
    if groups[0][1] == 2 and groups[1][1] == 2:
        return (3, group_ranks)
    if groups[0][1] == 2:
        return (2, group_ranks)
    return (1, tuple(sorted(ranks, reverse=True)))

def best_hands(hands):
    if not hands:
        return []
    scores = [_score(h) for h in hands]
    best = max(scores)
    return [h for h, s in zip(hands, scores) if s == best]
