import re

VOWELS = "aeiou"

def _translate_word(word):
    if not word:
        return word
    low = word.lower()
    # Rule 1
    if low[0] in VOWELS or low.startswith("xr") or low.startswith("yt"):
        return word + "ay"
    # Rule 3: consonants (possibly zero) followed by "qu"
    m = re.match(r"^([^aeiou]*?)qu", low)
    if m:
        # Ensure prefix is consonants only (regex ensures) and qu is before first vowel
        # m.end() includes qu
        return word[m.end():] + word[:m.end()] + "ay"
    # Rule 4: consonants followed by "y"
    m = re.match(r"^([^aeiouy]+)y", low)
    if m:
        return word[m.end(1):] + word[:m.end(1)] + "ay"
    # Rule 2: initial consonant cluster
    m = re.match(r"^([^aeiou]+)", low)
    if m:
        return word[m.end():] + word[:m.end()] + "ay"
    return word + "ay"

def translate(text):
    if not text:
        return text
    return " ".join(_translate_word(w) for w in text.split(" "))
