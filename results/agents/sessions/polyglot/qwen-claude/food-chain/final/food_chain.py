"""Generate the lyrics of the cumulative song
'I Know an Old Lady Who Swallowed a Fly'.

The song is generated algorithmically from a small data model:
each animal knows the animal it was swallowed to catch, and each
animal (except the fly) has a unique second line. The verses are
built by walking the food chain backwards from the swallowed animal
down to the fly.
"""

# The food chain, in the order the animals are swallowed.
ANIMALS = ["fly", "spider", "bird", "cat", "dog", "goat", "cow", "horse"]

# The unique second line of each verse, keyed by the animal swallowed.
VERSE_LINES = {
    "spider": "It wriggled and jiggled and tickled inside her.",
    "bird": "How absurd to swallow a bird!",
    "cat": "Imagine that, to swallow a cat!",
    "dog": "What a hog, to swallow a dog!",
    "goat": "Just opened her throat and swallowed a goat!",
    "cow": "I don't know how she swallowed a cow!",
}

# The animal the spider is caught with, and the special way the bird
# verse refers back to it.
SPIDER = "spider"
FLY = "fly"
BIRD = "bird"

# The final verse: the horse kills the lady.
HORSE = "horse"


def _swallowing_line(animal, prey):
    """'She swallowed the X to catch the Y.' for a given link."""
    return f"She swallowed the {animal} to catch the {prey}."


def _verse(animal):
    """Build the lines of the verse in which the lady swallows `animal`."""
    lines = [f"I know an old lady who swallowed a {animal}."]

    if animal == HORSE:
        # The horse is the end of the chain: she's dead, of course!
        lines.append("She's dead, of course!")
        return lines

    # The unique second line of the verse (the fly has none: it goes
    # straight to the refrain).
    if animal != FLY:
        lines.append(VERSE_LINES[animal])

    # Walk the food chain backwards: the animal was swallowed to catch
    # the one before it, and so on down to the fly.
    index = ANIMALS.index(animal)
    while index > 0:
        animal = ANIMALS[index]
        prey = ANIMALS[index - 1]
        if animal == BIRD and prey == SPIDER:
            # The bird verse folds the spider's description into the line.
            lines.append(
                "She swallowed the bird to catch the spider "
                "that wriggled and jiggled and tickled inside her."
            )
        else:
            lines.append(_swallowing_line(animal, prey))
        index -= 1

    # Every verse except the horse's ends with the fly refrain.
    lines.append("I don't know why she swallowed the fly. Perhaps she'll die.")
    return lines


def recite(start_verse, end_verse):
    """Return the lyrics of verses `start_verse` through `end_verse`.

    Verses are separated by an empty string.
    """
    verses = [_verse(animal) for animal in ANIMALS[start_verse - 1:end_verse]]
    lines = []
    for i, verse in enumerate(verses):
        if i:
            lines.append("")
        lines.extend(verse)
    return lines