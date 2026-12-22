VOWELS = set("aeiou")


def _translate_word(word):
    lower = word.lower()
    if lower[0] in VOWELS or lower.startswith("xr") or lower.startswith("yt"):
        return word + "ay"

    # Rule 3: consonants (possibly none) followed by "qu"
    qu_idx = lower.find("qu")
    if qu_idx != -1 and all(c not in VOWELS for c in lower[:qu_idx]):
        return word[qu_idx + 2:] + word[:qu_idx + 2] + "ay"

    # Consonant prefix: letters before first vowel (y counts as consonant here)
    i = 0
    while i < len(lower) and lower[i] not in VOWELS and not (lower[i] == "y" and i > 0):
        i += 1

    # Rule 4: consonants followed by "y" (y acts as vowel)
    if i > 0 and i < len(lower) and lower[i] == "y":
        return word[i:] + word[:i] + "ay"

    # Rule 2: move leading consonant cluster
    return word[i:] + word[:i] + "ay"


def translate(text):
    return " ".join(_translate_word(word) for word in text.split())
