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

SPECIAL = {
    "spider": "It wriggled and jiggled and tickled inside her.",
    "bird": "How absurd to swallow a bird!",
    "cat": "Imagine that, to swallow a cat!",
    "dog": "What a hog, to swallow a dog!",
    "goat": "Just opened her throat and swallowed a goat!",
    "cow": "I don't know how she swallowed a cow!",
    "horse": "She's dead, of course!",
}

SPIDER_SUFFIX = " that wriggled and jiggled and tickled inside her"


def recite(start_verse, end_verse):
    lines = []
    for verse in range(start_verse, end_verse + 1):
        if lines:
            lines.append("")
        animal = ANIMALS[verse - 1]
        lines.append(f"I know an old lady who swallowed a {animal}.")
        if animal in SPECIAL:
            lines.append(SPECIAL[animal])
        if animal == "horse":
            continue
        # Chain down to spider/fly
        for i in range(verse, 1, -1):
            current = ANIMALS[i - 1]
            prey = ANIMALS[i - 2]
            suffix = SPIDER_SUFFIX if prey == "spider" else ""
            lines.append(f"She swallowed the {current} to catch the {prey}{suffix}.")
        if animal != "horse":
            lines.append("I don't know why she swallowed the fly. Perhaps she'll die.")
    return lines
