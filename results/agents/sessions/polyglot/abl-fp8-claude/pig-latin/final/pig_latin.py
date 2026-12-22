VOWELS = set("aeiou")


def _translate_word(word):
    if not word:
        return word
    lower = word.lower()

    # Rule 1: vowel, "xr", or "yt" at start
    if lower[0] in VOWELS or lower.startswith("xr") or lower.startswith("yt"):
        return word + "ay"

    # Rule 3: consonants (possibly none) followed by "qu"
    qu_index = lower.find("qu")
    if qu_index != -1 and all(c not in VOWELS for c in lower[:qu_index]):
        return word[qu_index + 2:] + word[:qu_index + 2] + "ay"

    # Rule 4: consonants followed by "y" (y acting as a vowel)
    i = 0
    while i < len(lower) and lower[i] not in VOWELS and lower[i] != "y":
        i += 1
    if i > 0 and i < len(lower) and lower[i] == "y":
        return word[i:] + word[:i] + "ay"

    # Rule 2: move initial consonant cluster to the end
    i = 0
    while i < len(lower) and lower[i] not in VOWELS:
        i += 1
    return word[i:] + word[:i] + "ay"


def translate(text):
    return " ".join(_translate_word(word) for word in text.split())
