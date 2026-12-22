import re
from collections import Counter
from itertools import combinations

RANKS = "23456789TJQKA"
RANK_VALUE = {rank: i for i, rank in enumerate(RANKS)}
RANK_VALUE["10"] = RANK_VALUE["T"]


def parse_card(card):
    match = re.fullmatch(r"(10|[2-9TJQKA])([SHDC])", card)
    if not match:
        raise ValueError(f"Invalid card: {card}")
    rank, _ = match.groups()
    return RANK_VALUE[rank]


def parse_hand(hand):
    return sorted((parse_card(card) for card in hand.split()), reverse=True)


def straight_high(values):
    unique = sorted(set(values))
    if 14 in unique:  # ace can also start a wheel: A-2-3-4-5
        unique.append(1)
    for high in range(max(unique), 4, -1):
        if all(high - i in unique for i in range(5)):
            return high
    if 5 in unique:  # wheel: A-2-3-4-5
        return 5
    return None


def evaluate(hand):
    values = parse_hand(hand)
    counts = Counter(values)
    groups = sorted(counts.items(), key=lambda item: (item[1], item[0]), reverse=True)
    counts_desc = [count for _, count in groups]
    ranks_desc = [rank for rank, _ in groups]

    is_flush = len(set(hand.split()[i][-1] for i in range(5))) == 1
    high = straight_high(values)
    is_straight = high is not None

    if is_straight and is_flush:
        return (8, high)
    if counts_desc[0] == 4:
        return (7, ranks_desc[0], ranks_desc[1])
    if counts_desc[0] == 3 and counts_desc[1] == 2:
        return (6, ranks_desc[0], ranks_desc[1])
    if is_flush:
        return (5, *values)
    if is_straight:
        return (4, high)
    if counts_desc[0] == 3:
        return (3, ranks_desc[0], *ranks_desc[1:])

    # Three of a kind: compare the triplet first, then all remaining cards.
    if counts_desc[0] == 2 and counts_desc[1] == 2:
        return (2, ranks_desc[0], ranks_desc[1], ranks_desc[2])
    if counts_desc[0] == 2:
        return (1, ranks_desc[0], *ranks_desc[1:])
    return (0, *values)


def compare(a, b):
    return a == b


def best_hands(hands):
    scored = [(evaluate(hand), hand) for hand in hands]
    best = max(scored, key=lambda item: item[0])[0]
    return [hand for score, hand in scored if compare(score, best)]