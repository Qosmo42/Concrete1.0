ANIMALS = [
    "fly",
    "spider",
    "bird",
    "cat",
    "dog",
    "goat",
    "cow",
    "horse",
]

# Reaction line for each animal (index 0 = fly has none; handled specially).
REACTIONS = {
    "spider": "It wriggled and jiggled and tickled inside her.",
    "bird": "How absurd to swallow a bird!",
    "cat": "Imagine that, to swallow a cat!",
    "dog": "What a hog, to swallow a dog!",
    "goat": "Just opened her throat and swallowed a goat!",
    "cow": "I don't know how she swallowed a cow!",
    "horse": "She's dead, of course!",
}

SPIDER_SUFFIX = " that wriggled and jiggled and tickled inside her"


def _verse_lines(verse):
    """Lines for a single 1-indexed verse."""
    animal = ANIMALS[verse - 1]
    lines = [f"I know an old lady who swallowed a {animal}."]

    if verse == 1:
        lines.append("I don't know why she swallowed the fly. Perhaps she'll die.")
        return lines

    if verse == len(ANIMALS):  # horse
        lines.append(REACTIONS[animal])
        return lines

    lines.append(REACTIONS[animal])

    # Unwind the chain: this animal ate the previous, which ate the one
    # before, ... down to the spider eating the fly.
    for i in range(verse - 1, 0, -1):
        prey = ANIMALS[i - 1]
        suffix = SPIDER_SUFFIX if prey == "spider" else ""
        lines.append(
            f"She swallowed the {ANIMALS[i]} to catch the {prey}{suffix}."
        )

    lines.append("I don't know why she swallowed the fly. Perhaps she'll die.")
    return lines


def recite(start_verse, end_verse):
    result = []
    for verse in range(start_verse, end_verse + 1):
        if verse > start_verse:
            result.append("")
        result.extend(_verse_lines(verse))
    return result
