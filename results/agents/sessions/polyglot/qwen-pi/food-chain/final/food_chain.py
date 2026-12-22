def recite(start_verse, end_verse):
    animals = [
        ("fly", "I don't know why she swallowed the fly. Perhaps she'll die."),
        ("spider", "It wriggled and jiggled and tickled inside her."),
        ("bird", "How absurd to swallow a bird!"),
        ("cat", "Imagine that, to swallow a cat!"),
        ("dog", "What a hog, to swallow a dog!"),
        ("goat", "Just opened her throat and swallowed a goat!"),
        ("cow", "I don't know how she swallowed a cow!"),
        ("horse", "She's dead, of course!"),
    ]

    result = []
    for verse_num in range(start_verse, end_verse + 1):
        if verse_num > start_verse:
            result.append("")

        animal, second_line = animals[verse_num - 1]
        result.append(f"I know an old lady who swallowed a {animal}.")

        if verse_num == 1:
            result.append(second_line)
        elif verse_num == 8:
            result.append(second_line)
        else:
            result.append(second_line)
            for i in range(verse_num - 1, 0, -1):
                current_animal = animals[i][0]
                target_animal = animals[i - 1][0]
                if target_animal == "spider":
                    result.append(f"She swallowed the {current_animal} to catch the {target_animal} that wriggled and jiggled and tickled inside her.")
                else:
                    result.append(f"She swallowed the {current_animal} to catch the {target_animal}.")
            result.append("I don't know why she swallowed the fly. Perhaps she'll die.")

    return result