def proverb(*items, qualifier=None):
    if not items:
        return []
    lines = [
        f"For want of a {current} the {next_item} was lost."
        for current, next_item in zip(items, items[1:])
    ]
    first = f"{qualifier} {items[0]}" if qualifier else items[0]
    lines.append(f"And all for the want of a {first}.")
    return lines
