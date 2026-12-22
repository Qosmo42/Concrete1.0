_ANIMALS = [
    ("fly", None),
    ("spider", "It wriggled and jiggled and tickled inside her."),
    ("bird", "How absurd to swallow a bird!"),
    ("cat", "Imagine that, to swallow a cat!"),
    ("dog", "What a hog, to swallow a dog!"),
    ("goat", "Just opened her throat and swallowed a goat!"),
    ("cow", "I don't know how she swallowed a cow!"),
    ("horse", "She's dead, of course!"),
]

_SPIDER_SUFFIX = " that wriggled and jiggled and tickled inside her"


def _verse(index):
    animal, reaction = _ANIMALS[index]
    lines = [f"I know an old lady who swallowed a {animal}."]
    if reaction is not None:
        lines.append(reaction)
    if index == len(_ANIMALS) - 1:  # horse: dead, no chain
        return lines
    for k in range(index, 0, -1):
        current = _ANIMALS[k][0]
        nxt = _ANIMALS[k - 1][0]
        suffix = _SPIDER_SUFFIX if nxt == "spider" else ""
        lines.append(f"She swallowed the {current} to catch the {nxt}{suffix}.")
    lines.append("I don't know why she swallowed the fly. Perhaps she'll die.")
    return lines


def recite(start_verse, end_verse):
    lines = []
    for i in range(start_verse - 1, end_verse):
        if lines:
            lines.append("")
        lines.extend(_verse(i))
    return lines
