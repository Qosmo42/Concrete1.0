import re

VOWELS = set("aeiou")

def _translate_word(word):
    if not word:
        return word
    lower = word.lower()
    # Rule 1
    if lower[0] in VOWELS or lower.startswith("xr") or lower.startswith("yt"):
        return word + "ay"
    # Find initial consonant cluster (non-vowels; y counts as consonant here)
    i = 0
    while i < len(lower) and lower[i] not in VOWELS:
        i += 1
    # i is length of initial consonant cluster
    # Rule 3: "qu" at start or consonants followed by "qu" (u is part of qu)
    if lower.startswith("qu"):
        return word[2:] + word[:2] + "ay"
    if 0 < i < len(lower) and lower[i] == "u" and lower[i-1] == "q":
        return word[i+1:] + word[:i+1] + "ay"
    # Rule 4: cluster followed by "y" (and cluster non-empty, and y not part of cluster? 
    # Since y is non-vowel, our scan would have included y in cluster. Need special handling:
    # Actually if word starts with consonants then y, the y should be first y in cluster.
    # Find first 'y' in initial cluster.
    # But if word starts with y itself, that's not Rule 4 (it's Rule 2).
    # So look for y at position >0 within cluster.
    for j in range(1, i):
        if lower[j] == "y":
            return word[j:] + word[:j] + "ay"
    # Rule 2
    if i == 0 or i >= len(word):
        return word + "ay"
    return word[i:] + word[:i] + "ay"

def translate(text):
    # Split preserving whitespace? Tests use single spaces. Use regex to replace words.
    return re.sub(r"[A-Za-z]+", lambda m: _translate_word(m.group(0)), text)
