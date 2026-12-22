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


def recite(start, take=1):
    lines = []
    for i in range(take):
        n = start - i
        remaining = n - 1
        # First two lines: capitalized number
        first = f"{_NUMBERS[n].capitalize()} green {'bottle' if n == 1 else 'bottles'} hanging on the wall,"
        lines.append(first)
        lines.append(first)
        lines.append("And if one green bottle should accidentally fall,")
        lines.append(
            f"There'll be {_NUMBERS[remaining]} green {'bottle' if remaining == 1 else 'bottles'} hanging on the wall."
        )
        if i < take - 1:
            lines.append("")
    return lines
