from collections import Counter
from itertools import combinations

RANKS = "23456789TJQKA"
RANK_MAP = {r: i for i, r in enumerate(RANKS)}
RANK_MAP["T"] = 9
RANK_MAP["10"] = 9


def _parse(card):
    rank, suit = card[:-1], card[-1]
    return RANK_MAP[rank], suit


def _hand_score(hand):
    cards = hand.split()
    parsed = [_parse(c) for c in cards]
    ranks = sorted((r for r, _ in parsed), reverse=True)
    suits = [s for _, s in parsed]

    counts = Counter(ranks)
    # groups sorted by (count, rank) descending
    groups = sorted(counts.items(), key=lambda kv: (kv[1], kv[0]), reverse=True)

    is_flush = len(set(suits)) == 1

    # straight detection
    unique = sorted(set(ranks))
    straight_high = None
    if len(unique) == 5:
        if unique[-1] - unique[0] == 4:
            straight_high = unique[-1]
        elif unique == [0, 1, 2, 3, 12]:  # A-2-3-4-5
            straight_high = 3  # 5-high straight
    is_straight = straight_high is not None

    if is_straight and is_flush:
        return (8, straight_high)
    if groups[0][1] == 4:
        quad = groups[0][0]
        kicker = max(r for r in ranks if r != quad)
        return (7, quad, kicker)
    if groups[0][1] == 3 and len(groups) > 1 and groups[1][1] == 2:
        return (6, groups[0][0], groups[1][0])
    if is_flush:
        return (5,) + tuple(ranks)
    if is_straight:
        return (4, straight_high)
    if groups[0][1] == 3:
        trip = groups[0][0]
        kickers = sorted((r for r in ranks if r != trip), reverse=True)
        return (3, trip) + tuple(kickers)
    if groups[0][1] == 2 and len(groups) > 1 and groups[1][1] == 2:
        high, low = groups[0][0], groups[1][0]
        kicker = max(r for r in ranks if r != high and r != low)
        return (2, high, low, kicker)
    if groups[0][1] == 2:
        pair = groups[0][0]
        kickers = sorted((r for r in ranks if r != pair), reverse=True)
        return (1, pair) + tuple(kickers)
    return (0,) + tuple(ranks)


def _cmp(a, b):
    # compare tuples of possibly different lengths, padding with -1
    n = max(len(a), len(b))
    return (tuple(a) + (-1,) * (n - len(a))) > (tuple(b) + (-1,) * (n - len(b)))
def best_hands(hands):
    scores = {h: _hand_score(h) for h in hands}
    best = hands[0]
    for h in hands:
        if _cmp(scores[h], scores[best]):
            best = h
    return [h for h in hands if scores[h] == scores[best]]