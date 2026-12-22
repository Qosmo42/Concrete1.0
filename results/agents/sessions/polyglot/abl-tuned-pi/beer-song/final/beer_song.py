def _phrase(n):
    if n == 0:
        return "no more bottles of beer"
    if n == 1:
        return "1 bottle of beer"
    return f"{n} bottles of beer"


def recite(start, take=1):
    verses = []
    for i in range(take):
        n = start - i
        if n == 0:
            verses.append([
                "No more bottles of beer on the wall, no more bottles of beer.",
                "Go to the store and buy some more, 99 bottles of beer on the wall.",
            ])
        elif n == 1:
            verses.append([
                "1 bottle of beer on the wall, 1 bottle of beer.",
                "Take it down and pass it around, no more bottles of beer on the wall.",
            ])
        else:
            verses.append([
                f"{_phrase(n)} on the wall, {_phrase(n)}.",
                f"Take one down and pass it around, {_phrase(n - 1)} on the wall.",
            ])
    result = []
    for idx, verse in enumerate(verses):
        if idx:
            result.append("")
        result.extend(verse)
    return result
