from collections import Counter

_RANKS = {"2":2,"3":3,"4":4,"5":5,"6":6,"7":7,"8":8,"9":9,"10":10,"J":11,"Q":12,"K":13,"A":14}

def _score(hand):
    cards = hand.split()
    ranks = [_RANKS[c[:-1]] for c in cards]
    suits = [c[-1] for c in cards]
    is_flush = len(set(suits)) == 1
    uniq = sorted(set(ranks))
    straight_high = None
    if len(uniq) == 5:
        if uniq[-1] - uniq[0] == 4:
            straight_high = uniq[-1]
        elif uniq == [2,3,4,5,14]:
            straight_high = 5
    counts = Counter(ranks)
    # groups sorted by count desc, then rank desc
    groups = sorted(counts.items(), key=lambda kv: (kv[1], kv[0]), reverse=True)
    pattern = tuple(c for _, c in groups)
    if straight_high and is_flush:
        return (8, straight_high)
    if pattern == (4,1):
        return (7, groups[0][0], groups[1][0])
    if pattern == (3,2):
        return (6, groups[0][0], groups[1][0])
    if is_flush:
        return (5, *sorted(ranks, reverse=True))
    if straight_high:
        return (4, straight_high)
    if pattern == (3,1,1):
        return (3, groups[0][0], *sorted([r for r,c in groups[1:]], reverse=True))
    if pattern == (2,2,1):
        return (2, groups[0][0], groups[1][0], groups[2][0])
    if pattern == (2,1,1,1):
        return (1, groups[0][0], *sorted([r for r,c in groups[1:]], reverse=True))
    return (0, *sorted(ranks, reverse=True))

def best_hands(hands):
    scored = [(_score(h), h) for h in hands]
    best = max(s for s,_ in scored)
    return [h for s,h in scored if s == best]
