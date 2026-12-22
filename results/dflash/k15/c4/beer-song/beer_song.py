def _verse(n):
    if n == 0:
        return [
            "No more bottles of beer on the wall, no more bottles of beer.",
            "Go to the store and buy some more, 99 bottles of beer on the wall.",
        ]
    if n == 1:
        return [
            "1 bottle of beer on the wall, 1 bottle of beer.",
            "Take it down and pass it around, no more bottles of beer on the wall.",
        ]
    # n >= 2
    nxt = n - 1
    if nxt == 1:
        nxt_text = "1 bottle of beer on the wall"
    else:
        nxt_text = f"{nxt} bottles of beer on the wall"
    return [
        f"{n} bottles of beer on the wall, {n} bottles of beer.",
        f"Take one down and pass it around, {nxt_text}.",
    ]


def recite(start, take=1):
    verses = []
    for i in range(take):
        n = start - i
        if n < 0:
            n = 0  # shouldn't happen for valid inputs; clamp
        verses.append(_verse(n))
    result = []
    for idx, verse in enumerate(verses):
        if idx:
            result.append("")
        result.extend(verse)
    return result
