WORDS = {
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
    word = WORDS[n].capitalize()
    noun = "bottle" if n == 1 else "bottles"
    return f"{word} green {noun}"


def recite(start, take=1):
    lines = []
    for i in range(take):
        n = start - i
        if i:
            lines.append("")
        lines.append(f"{_phrase(n)} hanging on the wall,")
        lines.append(f"{_phrase(n)} hanging on the wall,")
        lines.append("And if one green bottle should accidentally fall,")
        lines.append(f"There'll be {_phrase(n - 1).lower()} hanging on the wall.")
    return lines
