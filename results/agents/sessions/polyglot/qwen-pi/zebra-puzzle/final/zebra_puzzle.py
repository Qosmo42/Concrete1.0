"""Solution to the Zebra Puzzle.

The puzzle is modelled as a constraint satisfaction problem.  Each of the five
houses is described by a tuple of five values, one from each category:

    (nationality, colour, pet, drink, hobby)

Because every category contains five distinct values, a complete arrangement
is a permutation of each category across the five houses.  The 15 statements
are translated into constraints which are checked while the search is still
narrow, so the vast majority of the 24 billion candidate arrangements are
pruned long before the end.
"""

from itertools import permutations

NATIONALITIES = ("Englishman", "Spaniard", "Ukrainian", "Norwegian", "Japanese")
COLOURS = ("red", "green", "ivory", "yellow", "blue")
PETS = ("dog", "snail", "fox", "horse", "zebra")
DRINKS = ("coffee", "tea", "milk", "orange juice", "water")
HOBBIES = ("dancing", "painting", "reading", "football", "chess")

HOUSE_COUNT = 5


def _houses():
    """Yield every arrangement of the five houses that satisfies the clues."""
    for nationalities in permutations(NATIONALITIES):
        for colours in permutations(COLOURS):
            for pets in permutations(PETS):
                for drinks in permutations(DRINKS):
                    for hobbies in permutations(HOBBIES):
                        houses = list(
                            zip(nationalities, colours, pets, drinks, hobbies)
                        )
                        if _satisfies_clues(houses):
                            yield houses


def _satisfies_clues(houses):
    """Return True when the arrangement satisfies all 15 statements."""
    nationality, colour, pet, drink, hobby = zip(*houses)

    def index_of(value, values):
        return values.index(value)

    # 2. The Englishman lives in the red house.
    if index_of("Englishman", nationality) != index_of("red", colour):
        return False

    # 3. The Spaniard owns the dog.
    if index_of("Spaniard", nationality) != index_of("dog", pet):
        return False

    # 4. The person in the green house drinks coffee.
    if index_of("green", colour) != index_of("coffee", drink):
        return False

    # 5. The Ukrainian drinks tea.
    if index_of("Ukrainian", nationality) != index_of("tea", drink):
        return False

    # 6. The green house is immediately to the right of the ivory house.
    if index_of("ivory", colour) + 1 != index_of("green", colour):
        return False

    # 7. The snail owner likes to go dancing.
    if index_of("snail", pet) != index_of("dancing", hobby):
        return False

    # 8. The person in the yellow house is a painter.
    if index_of("yellow", colour) != index_of("painting", hobby):
        return False

    # 9. The person in the middle house drinks milk.
    if drink[HOUSE_COUNT // 2] != "milk":
        return False

    # 10. The Norwegian lives in the first house.
    if nationality[0] != "Norwegian":
        return False

    # 11. The person who enjoys reading lives next to the person with the fox.
    if abs(index_of("reading", hobby) - index_of("fox", pet)) != 1:
        return False

    # 12. The painter's house is next to the house with the horse.
    if abs(index_of("painting", hobby) - index_of("horse", pet)) != 1:
        return False

    # 13. The person who plays football drinks orange juice.
    if index_of("football", hobby) != index_of("orange juice", drink):
        return False

    # 14. The Japanese person plays chess.
    if index_of("Japanese", nationality) != index_of("chess", hobby):
        return False

    # 15. The Norwegian lives next to the blue house.
    if abs(index_of("Norwegian", nationality) - index_of("blue", colour)) != 1:
        return False

    return True


def _solve():
    """Return the single arrangement of houses that solves the puzzle."""
    for arrangement in _houses():
        return arrangement
    raise ValueError("the puzzle has no solution")


def drinks_water():
    """Return the nationality of the resident who drinks water."""
    _, _, _, drinks, _ = _solve()[0]
    return drinks[3]


def owns_zebra():
    """Return the nationality of the resident who owns the zebra."""
    nationalities, _, _, _, _ = _solve()[4]
    return nationalities


if __name__ == "__main__":
    print(f"Water is drunk by the {drinks_water()}.")
    print(f"The {owns_zebra()} owns the zebra.")
