VOWELS = set("aeiou")


def _translate_word(word):
    if not word:
        return word
    lower = word.lower()

    # Rule 1: vowel, "xr", or "yt" at start
    if lower[0] in VOWELS or lower.startswith("xr") or lower.startswith("yt"):
        return word + "ay"

    # Rule 3: zero or more consonants followed by "qu"
    qu_index = lower.find("qu")
    if qu_index != -1 and all(c not in VOWELS for c in lower[:qu_index]):
        # Only if "qu" occurs before any vowel (guaranteed by all-consonant prefix)
        # and the prefix is consonants only; also ensure no 'y' vowel handling needed
        # (prefix consonants may include y as consonant, which is fine).
        prefix = word[: qu_index + 2]
        return word[qu_index + 2 :] + prefix + "ay"

    # Rules 2 & 4: scan initial consonant cluster
    i = 0
    while i < len(word) and lower[i] not in VOWELS:
        if lower[i] == "y" and i > 0:
            # Rule 4: 'y' acts as vowel; move only preceding consonants
            prefix = word[:i]
            return word[i:] + prefix + "ay"
        i += 1

    if i == 0:
        # Should have been caught by Rule 1, but be safe
        return word + "ay"
    if i == len(word):
        # No vowel at all: move whole word (degenerate case)
        return word + "ay"

    # Rule 2: move initial consonant cluster
    prefix = word[:i]
    return word[i:] + prefix + "ay"


def translate(text):
    return " ".join(_translate_word(word) for word in text.split(" "))
