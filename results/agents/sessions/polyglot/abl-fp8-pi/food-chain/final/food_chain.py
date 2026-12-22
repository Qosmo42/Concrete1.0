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

REACTIONS = {
    2: "It wriggled and jiggled and tickled inside her.",
    3: "How absurd to swallow a bird!",
    4: "Imagine that, to swallow a cat!",
    5: "What a hog, to swallow a dog!",
    6: "Just opened her throat and swallowed a goat!",
    7: "I don't know how she swallowed a cow!",
    8: "She's dead, of course!",
}

SPIDER_SUFFIX = " that wriggled and jiggled and tickled inside her"


def recite(start_verse, end_verse):
    lines = []
    for verse in range(start_verse, end_verse + 1):
        if lines:
            lines.append("")
        animal = ANIMALS[verse - 1]
        lines.append(f"I know an old lady who swallowed a {animal}.")
        if verse == 8:
            lines.append(REACTIONS[verse])
            continue
        if verse in REACTIONS:
            lines.append(REACTIONS[verse])
        # Chain down to spider (index 2)
        for i in range(verse, 1, -1):
            prey = ANIMALS[i - 2]  # animal i-1 (1-indexed)
            suffix = SPIDER_SUFFIX if prey == "spider" else ""
            lines.append(
                f"She swallowed the {ANIMALS[i - 1]} to catch the {prey}{suffix}."
            )
        lines.append(
            "I don't know why she swallowed the fly. Perhaps she'll die."
        )
    return lines
