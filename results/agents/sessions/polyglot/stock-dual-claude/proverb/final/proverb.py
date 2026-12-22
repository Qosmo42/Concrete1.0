def proverb(*items, qualifier=None):
    if not items:
        return []
    lines = [
        f"For want of a {current} the {following} was lost."
        for current, following in zip(items, items[1:])
    ]
    first = items[0]
    if qualifier:
        first = f"{qualifier} {first}"
    lines.append(f"And all for the want of a {first}.")
    return lines
