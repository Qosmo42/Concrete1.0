def recite(start, take=1):
    """Recite `take` verses of 99 Bottles of Beer, starting at `start`."""
    lines = []
    for verse in range(take):
        count = start - verse
        if verse:
            lines.append("")
        lines.extend(_verse(count))
    return lines


def _verse(count):
    if count == 0:
        return [
            "No more bottles of beer on the wall, no more bottles of beer.",
            "Go to the store and buy some more, 99 bottles of beer on the wall.",
        ]
    if count == 1:
        return [
            "1 bottle of beer on the wall, 1 bottle of beer.",
            "Take it down and pass it around, no more bottles of beer on the wall.",
        ]
    return [
        f"{count} bottles of beer on the wall, {count} bottles of beer.",
        f"Take one down and pass it around, {count - 1} bottle{'s' if count - 1 != 1 else ''} of beer on the wall.",
    ]