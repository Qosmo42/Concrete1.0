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


def _phrase(n):
    # Returns "X green bottle(s)" with correct capitalization handling done by caller.
    word = _NUMBERS[n]
    noun = "bottle" if n == 1 else "bottles"
    return f"{word} green {noun}"


def recite(start, take=1):
    lines = []
    for i in range(take):
        n = start - i
        if i > 0:
            lines.append("")
        first = _phrase(n)
        # Capitalize first letter for the hanging lines
        first_cap = first[0].upper() + first[1:]
        lines.append(f"{first_cap} hanging on the wall,")
        lines.append(f"{first_cap} hanging on the wall,")
        lines.append("And if one green bottle should accidentally fall,")
        remaining = _phrase(n - 1)
        lines.append(f"There'll be {remaining} hanging on the wall.")
    return lines
