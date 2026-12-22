def _quantity(n, capitalize=False):
    if n == 0:
        return "No more bottles of beer" if capitalize else "no more bottles of beer"
    if n == 1:
        return "1 bottle of beer"
    return f"{n} bottles of beer"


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
        f"{_quantity(n)} on the wall, {_quantity(n)}.",
        f"Take one down and pass it around, {_quantity(n - 1)} on the wall.",
    ]


def recite(start, take=1):
    verses = []
    for i in range(take):
        if i:
            verses.append("")
        verses.extend(_verse(start - i))
    return verses
