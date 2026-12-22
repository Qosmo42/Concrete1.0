from collections import Counter

_RANKS = {'2':2,'3':3,'4':4,'5':5,'6':6,'7':7,'8':8,'9':9,'10':10,'J':11,'Q':12,'K':13,'A':14}

def _score(hand_str):
    cards = hand_str.split()
    ranks = []
    suits = []
    for c in cards:
        ranks.append(_RANKS[c[:-1]])
        suits.append(c[-1])
    is_flush = len(set(suits)) == 1
    # straight detection
    uniq = sorted(set(ranks), reverse=True)
    straight_high = None
    if len(uniq) == 5:
        if uniq[0] - uniq[-1] == 4:
            straight_high = uniq[0]
        elif uniq == [14,5,4,3,2]:
            straight_high = 5
    counts = Counter(ranks)
    # groups sorted by (count, rank) descending
    groups = sorted(counts.items(), key=lambda kv: (kv[1], kv[0]), reverse=True)
    # groups: list of (rank, count)
    pattern = tuple(c for _, c in groups)
    sorted_ranks_desc = sorted(ranks, reverse=True)

    if straight_high and is_flush:
        return (8, straight_high)
    if pattern == (4,1):
        return (7, groups[0][0], groups[1][0])
    if pattern == (3,2):
        return (6, groups[0][0], groups[1][0])
    if is_flush:
        return (5, *sorted_ranks_desc)
    if straight_high:
        return (4, straight_high)
    if pattern == (3,1,1):
        kickers = sorted([r for r,c in groups[1:]], reverse=True)
        return (3, groups[0][0], *kickers)
    if pattern == (2,2,1):
        pairs = sorted([r for r,c in groups if c==2], reverse=True)
        kicker = [r for r,c in groups if c==1][0]
        return (2, *pairs, kicker)
    if pattern == (2,1,1,1):
        kickers = sorted([r for r,c in groups[1:]], reverse=True)
        return (1, groups[0][0], *kickers)
    return (0, *sorted_ranks_desc)

def best_hands(hands):
    if not hands:
        return []
    scores = [_score(h) for h in hands]
    best = max(scores)
    return [h for h, s in zip(hands, scores) if s == best]
