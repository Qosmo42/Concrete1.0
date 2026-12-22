WORDS = {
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


def _phrase(n, capitalize=True):
    word = WORDS[n]
    if not capitalize:
        word = word.lower()
    noun = "bottle" if n == 1 else "bottles"
    return f"{word} green {noun}"


def recite(start, take=1):
    lines = []
    for i in range(take):
        n = start - i
        if i > 0:
            lines.append("")
        lines.append(f"{_phrase(n)} hanging on the wall,")
        lines.append(f"{_phrase(n)} hanging on the wall,")
        lines.append("And if one green bottle should accidentally fall,")
        lines.append(f"There'll be {_phrase(n - 1, capitalize=False)} hanging on the wall.")
    return lines
