def recite(start_verse, end_verse):
    animals = [
        ("fly", None),
        ("spider", "It wriggled and jiggled and tickled inside her."),
        ("bird", "How absurd to swallow a bird!"),
        ("cat", "Imagine that, to swallow a cat!"),
        ("dog", "What a hog, to swallow a dog!"),
        ("goat", "Just opened her throat and swallowed a goat!"),
        ("cow", "I don't know how she swallowed a cow!"),
        ("horse", "She's dead, of course!"),
    ]

    verses = []
    for verse_num in range(start_verse, end_verse + 1):
        animal, special = animals[verse_num - 1]
        lines = [f"I know an old lady who swallowed a {animal}."]
        if special:
            lines.append(special)
        if verse_num < len(animals):  # not horse
            # Chain down to fly
            for i in range(verse_num - 1, 0, -1):
                current = animals[i][0]
                nxt = animals[i - 1][0]
                line = f"She swallowed the {current} to catch the {nxt}"
                if nxt == "spider":
                    line += " that wriggled and jiggled and tickled inside her"
                lines.append(line + ".")
            lines.append("I don't know why she swallowed the fly. Perhaps she'll die.")
        verses.append(lines)

    result = []
    for idx, verse in enumerate(verses):
        if idx:
            result.append("")
        result.extend(verse)
    return result
