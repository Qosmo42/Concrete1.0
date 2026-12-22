def _phrase(n):
    if n == 0:
        return "no more bottles"
    if n == 1:
        return "1 bottle"
    return f"{n} bottles"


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
    return [
        f"{_phrase(n)} of beer on the wall, {_phrase(n)} of beer.",
        f"Take one down and pass it around, {_phrase(n - 1)} of beer on the wall.",
    ]


def recite(start, take=1):
    lines = []
    for i in range(take):
        if i:
            lines.append("")
        lines.extend(_verse(start - i))
    return lines
