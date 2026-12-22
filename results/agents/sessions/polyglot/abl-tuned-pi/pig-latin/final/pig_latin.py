import re

VOWELS = set("aeiou")

def _translate_word(word):
    if not word:
        return word
    low = word.lower()
    # Rule 1
    if low[0] in VOWELS or low.startswith("xr") or low.startswith("yt"):
        return word + "ay"
    # Rule 3: consonants (possibly zero) followed by "qu"
    idx = low.find("qu")
    if idx != -1 and all(c not in VOWELS for c in low[:idx]):
        # Ensure "qu" is at start of consonant cluster (all preceding are consonants)
        # idx could be >0 only if preceding are consonants; also need qu not preceded by vowel (covered)
        return word[idx+2:] + word[:idx+2] + "ay"
    # Rule 4: consonants followed by "y" (y not counted in initial consonant scan)
    i = 0
    while i < len(low) and low[i] not in VOWELS and low[i] != "y":
        i += 1
    if i > 0 and i < len(low) and low[i] == "y":
        return word[i:] + word[:i] + "ay"
    # Rule 2: initial consonant cluster (y counts as consonant)
    i = 0
    while i < len(low) and low[i] not in VOWELS:
        i += 1
    if i > 0:
        return word[i:] + word[:i] + "ay"
    return word + "ay"

def translate(text):
    return re.sub(r"[A-Za-z]+", lambda m: _translate_word(m.group(0)), text)
