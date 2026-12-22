_NUMBERS = {
    0: "no",
    1: "One",
    2: "Two",
    3: "Three",
    4: "Four",
    5: "Five",
    6: "Six",
    7: "Seven",
    8: "Eight",
    9: "Nine",
    10: "Ten",
}


def _phrase(count):
    """Return e.g. 'One green bottle' / 'Two green bottles' / 'no green bottles'."""
    word = _NUMBERS[count]
    if count == 1:
        return f"{word} green bottle"
    return f"{word} green bottles"


def recite(start, take=1):
    lines = []
    for i in range(take):
        count = start - i
        if i > 0:
            lines.append("")
        lines.append(f"{_phrase(count)} hanging on the wall,")
        lines.append(f"{_phrase(count)} hanging on the wall,")
        lines.append("And if one green bottle should accidentally fall,")
        lines.append(f"There'll be {_phrase(count - 1).lower()} hanging on the wall.")
    return lines
