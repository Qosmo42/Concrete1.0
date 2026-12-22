NUMBER_WORDS = {
    0: "no",
    1: "one",
    2: "two",
    3: "three",
    4: "four",
    5: "five",
    6: "six",
    7: "seven",
    8: "eight",
    9: "nine",
    10: "ten",
}


def _bottles(count, capitalize=False):
    if count == 1:
        phrase = "one green bottle"
    elif count == 0:
        phrase = "no green bottles"
    else:
        phrase = f"{NUMBER_WORDS[count]} green bottles"
    return phrase.capitalize() if capitalize else phrase


def recite(start, take=1):
    lines = []
    for offset in range(take):
        count = start - offset
        if offset > 0:
            lines.append("")
        lines.append(f"{_bottles(count, capitalize=True)} hanging on the wall,")
        lines.append(f"{_bottles(count, capitalize=True)} hanging on the wall,")
        lines.append("And if one green bottle should accidentally fall,")
        lines.append(f"There'll be {_bottles(count - 1)} hanging on the wall.")
    return lines