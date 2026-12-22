ANIMALS = [
    ("fly", None),
    ("spider", "It wriggled and jiggled and tickled inside her."),
    ("bird", "How absurd to swallow a bird!"),
    ("cat", "Imagine that, to swallow a cat!"),
    ("dog", "What a hog, to swallow a dog!"),
    ("goat", "Just opened her throat and swallowed a goat!"),
    ("cow", "I don't know how she swallowed a cow!"),
    ("horse", "She's dead, of course!"),
]

SPIDER_SUFFIX = " that wriggled and jiggled and tickled inside her"
CLOSING = "I don't know why she swallowed the fly. Perhaps she'll die."


def recite(start_verse, end_verse):
    lines = []
    for verse in range(start_verse, end_verse + 1):
        if verse > start_verse:
            lines.append("")
        animal, reaction = ANIMALS[verse - 1]
        lines.append(f"I know an old lady who swallowed a {animal}.")
        if verse == 8:
            lines.append(reaction)
            continue
        if reaction:
            lines.append(reaction)
        # Chain down to fly
        for j in range(verse, 1, -1):
            current = ANIMALS[j - 1][0]
            target = ANIMALS[j - 2][0]
            suffix = SPIDER_SUFFIX if target == "spider" else ""
            lines.append(f"She swallowed the {current} to catch the {target}{suffix}.")
        lines.append(CLOSING)
    return lines
