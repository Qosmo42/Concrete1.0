VOWELS = "aeiou"


def _translate_word(word):
    lower = word.lower()

    # Rule 1: starts with a vowel, or "xr" or "yt" -> append "ay"
    if lower[0] in VOWELS or lower.startswith(("xr", "yt")):
        return word + "ay"

    # Rule 3: consonants followed by "qu" -> move consonants + "qu" to end
    qu_index = lower.find("qu")
    if qu_index != -1:
        return word[qu_index + 2:] + word[:qu_index + 2] + "ay"

    # Rule 4: consonants followed by "y" -> move consonants to end
    y_index = lower.find("y")
    if y_index != -1:
        return word[y_index:] + word[:y_index] + "ay"

    # Rule 2: one or more consonants -> move them to end
    return word[1:] + word[0] + "ay"


def translate(text):
    return " ".join(_translate_word(word) for word in text.split())
