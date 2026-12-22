def proverb(*items, qualifier=None):
    if not items:
        return []
    result = [
        f"For want of a {prev} the {next_item} was lost."
        for prev, next_item in zip(items, items[1:])
    ]
    first = f"{qualifier} {items[0]}" if qualifier else items[0]
    result.append(f"And all for the want of a {first}.")
    return result
