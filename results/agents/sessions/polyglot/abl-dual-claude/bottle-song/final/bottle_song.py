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
    # Returns e.g. "Ten green bottles" / "One green bottle" / "no green bottles"
    word = _NUMBERS[count]
    noun = "bottle" if count == 1 else "bottles"
    return f"{word} green {noun}"


def recite(start, take=1):
    lines = []
    for i in range(take):
        count = start - i
        if count < 0:
            break
        if i > 0:
            lines.append("")
        # First two lines: capitalized number phrase
        current = _phrase(count)
        # Capitalize first letter for first two lines
        current_cap = current[0].upper() + current[1:]
        lines.append(f"{current_cap} hanging on the wall,")
        lines.append(f"{current_cap} hanging on the wall,")
        lines.append("And if one green bottle should accidentally fall,")
        remaining = count - 1
        if remaining == 0:
            lines.append("There'll be no green bottles hanging on the wall.")
        else:
            rem = _phrase(remaining)
            lines.append(f"There'll be {rem} hanging on the wall.")
    return lines
