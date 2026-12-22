VOWELS = set("aeiou")


def _translate_word(word):
    if not word:
        return word
    lower = word.lower()
    # Rule 1: vowel, "xr", or "yt"
    if lower[0] in VOWELS or lower.startswith("xr") or lower.startswith("yt"):
        return word + "ay"

    # Rule 3: zero or more consonants followed by "qu"
    i = 0
    while i < len(lower) and lower[i] not in VOWELS:
        if lower[i:i + 2] == "qu":
            return word[i + 2:] + word[:i + 2] + "ay"
        i += 1

    # Rule 4: one or more consonants followed by "y" (y acting as vowel)
    i = 0
    while i < len(lower) and lower[i] not in VOWELS and lower[i] != "y":
        i += 1
    if i > 0 and i < len(lower) and lower[i] == "y":
        return word[i:] + word[:i] + "ay"

    # Rule 2: move initial consonant cluster to the end
    i = 0
    while i < len(lower) and lower[i] not in VOWELS:
        i += 1
    if i > 0:
        return word[i:] + word[:i] + "ay"
    return word + "ay"


def translate(text):
    return " ".join(_translate_word(word) for word in text.split(" "))
