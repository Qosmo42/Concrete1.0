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

SPIDER_CLAUSE = " that wriggled and jiggled and tickled inside her"
CLOSING = "I don't know why she swallowed the fly. Perhaps she'll die."


def recite(start_verse, end_verse):
    lines = []
    for verse in range(start_verse, end_verse + 1):
        if lines:
            lines.append("")
        animal, action = ANIMALS[verse - 1]
        lines.append(f"I know an old lady who swallowed a {animal}.")
        if verse == 8:
            lines.append(action)
            continue
        if action:
            lines.append(action)
        # Chain down to spider/fly
        for i in range(verse, 1, -1):
            current = ANIMALS[i - 1][0]
            prey = ANIMALS[i - 2][0]
            suffix = SPIDER_CLAUSE if prey == "spider" else ""
            lines.append(f"She swallowed the {current} to catch the {prey}{suffix}.")
        lines.append(CLOSING)
    return lines
