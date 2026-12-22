_NUMBERS = {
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


def _phrase(count):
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
        lines.append(f"{_phrase(count).capitalize()} hanging on the wall,")
        lines.append(f"{_phrase(count).capitalize()} hanging on the wall,")
        lines.append("And if one green bottle should accidentally fall,")
        lines.append(f"There'll be {_phrase(count - 1)} hanging on the wall.")
    return lines
