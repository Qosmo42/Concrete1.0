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

# Special second line for each animal (except fly, which has none).
SPECIAL = {
    "spider": "It wriggled and jiggled and tickled inside her.",
    "bird": "How absurd to swallow a bird!",
    "cat": "Imagine that, to swallow a cat!",
    "dog": "What a hog, to swallow a dog!",
    "goat": "Just opened her throat and swallowed a goat!",
    "cow": "I don't know how she swallowed a cow!",
    "horse": "She's dead, of course!",
}

CLOSING = "I don't know why she swallowed the fly. Perhaps she'll die."
SPIDER_CLAUSE = " that wriggled and jiggled and tickled inside her"


def _verse(verse_number):
    animal = ANIMALS[verse_number - 1]
    lines = [f"I know an old lady who swallowed a {animal}."]

    if animal == "horse":
        lines.append(SPECIAL[animal])
        return lines

    if animal in SPECIAL:
        lines.append(SPECIAL[animal])

    # Cumulative chain: this animal catches the previous one, etc.,
    # down to the spider catching the fly.
    for current_index in range(verse_number - 1, 0, -1):
        current = ANIMALS[current_index]
        next_animal = ANIMALS[current_index - 1]
        line = f"She swallowed the {current} to catch the {next_animal}"
        if next_animal == "spider":
            line += SPIDER_CLAUSE
        lines.append(line + ".")

    lines.append(CLOSING)
    return lines


def recite(start_verse, end_verse):
    verses = [_verse(v) for v in range(start_verse, end_verse + 1)]
    result = []
    for i, verse in enumerate(verses):
        if i:
            result.append("")
        result.extend(verse)
    return result
