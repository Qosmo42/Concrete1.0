VOWELS = "aeiou"
# "ch" and "qu" are treated as single consonant units, and "y" acts as a
# vowel when it follows a consonant cluster.
CLUSTERS = ("ch", "qu")


def _leading_consonants(word):
    """Return the index where the leading consonant cluster ends."""
    lowered = word.lower()
    index = 0
    length = len(lowered)

    while index < length:
        if lowered[index] in VOWELS:
            break
        if lowered[index] == "y":
            # A "y" only ends the cluster when it is not the first letter.
            if index > 0:
                break
            index += 1
            continue
        if lowered.startswith(CLUSTERS, index):
            index += 2
            continue
        index += 1

    return index


def _translate_word(word):
    lowered = word.lower()

    # Rule 1: starts with a vowel, "xr" or "yt"
    if lowered[0] in VOWELS or lowered.startswith(("xr", "yt")):
        return word + "ay"

    end = _leading_consonants(word)

    # Rule 3: consonants followed by "qu"
    if lowered.startswith("qu", end):
        return word[end + 2:] + word[:end + 2] + "ay"

    # Rule 4: consonants followed by "y"
    if lowered[end] == "y":
        return word[end:] + word[:end] + "ay"

    # Rule 2: one or more leading consonants
    return word[end:] + word[:end] + "ay"


def translate(text):
    return " ".join(_translate_word(word) for word in text.split())
