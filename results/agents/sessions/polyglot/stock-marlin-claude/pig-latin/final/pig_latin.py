VOWELS = set("aeiou")


def _translate_word(word):
    if not word:
        return word
    lower = word.lower()
    # Rule 1
    if lower[0] in VOWELS or lower.startswith("xr") or lower.startswith("yt"):
        return word + "ay"

    # Find initial consonant cluster (y counts as consonant at start)
    i = 0
    while i < len(lower) and lower[i] not in VOWELS:
        i += 1

    # Rule 3: consonants (possibly zero) followed by "qu"
    # "qu" starts at i-1 (q is consonant, u is first vowel) or at 0.
    if lower.startswith("qu") or (i > 0 and lower[i - 1:i + 1] == "qu"):
        k = 0 if lower.startswith("qu") else i - 1
        return word[k + 2:] + word[:k + 2] + "ay"

    # Rule 4: one or more consonants followed by "y"
    # i is first vowel; if i>0 and lower[i]=='y' ??? But y is not in VOWELS,
    # so loop above would have consumed y as consonant. Need check differently:
    # Scan consonants, but stop before a 'y' that is preceded by >=1 consonant
    # and is not at position 0. Actually initial cluster scan should treat
    # 'y' as vowel-like when preceded by consonants.
    # Recompute: find first position j where lower[j] is vowel or (lower[j]=='y' and j>0)
    j = 0
    while j < len(lower) and lower[j] not in VOWELS and not (lower[j] == "y" and j > 0):
        j += 1
    if j > 0 and j < len(lower) and lower[j] == "y":
        return word[j:] + word[:j] + "ay"

    # Rule 2: move initial consonant cluster (up to first vowel, y as consonant)
    # Use i computed above (y consumed as consonant if no vowel before it)
    if i == 0:
        return word + "ay"
    if i >= len(word):
        # All consonants: move all? Then empty + word + ay (same as +ay)
        return word + "ay"
    return word[i:] + word[:i] + "ay"


def translate(text):
    return " ".join(_translate_word(w) for w in text.split(" "))
