from itertools import permutations

_COLORS = ("red", "green", "ivory", "yellow", "blue")
_NATIONALITIES = ("Englishman", "Spaniard", "Ukrainian", "Norwegian", "Japanese")
_PETS = ("dog", "snail", "fox", "horse", "zebra")
_DRINKS = ("coffee", "tea", "milk", "orange juice", "water")
_HOBBIES = ("dancing", "painting", "reading", "football", "chess")


def _adjacent(a, b):
    return abs(a - b) == 1


def _solve():
    # Houses are indexed 0..4 (left to right).
    for nat in permutations(_NATIONALITIES):
        if nat[0] != "Norwegian":  # 10
            continue
        for color in permutations(_COLORS):
            # 6: green immediately to the right of ivory
            if color.index("green") != color.index("ivory") + 1:
                continue
            # 15: Norwegian next to blue house
            if not _adjacent(nat.index("Norwegian"), color.index("blue")):
                continue
            # 2: Englishman in red house
            if nat.index("Englishman") != color.index("red"):
                continue
            for pet in permutations(_PETS):
                # 3: Spaniard owns dog
                if nat.index("Spaniard") != pet.index("dog"):
                    continue
                for drink in permutations(_DRINKS):
                    # 4: green house drinks coffee
                    if color.index("green") != drink.index("coffee"):
                        continue
                    # 5: Ukrainian drinks tea
                    if nat.index("Ukrainian") != drink.index("tea"):
                        continue
                    # 9: middle house drinks milk
                    if drink[2] != "milk":
                        continue
                    for hobby in permutations(_HOBBIES):
                        # 8: yellow house is a painter
                        if color.index("yellow") != hobby.index("painting"):
                            continue
                        # 7: snail owner likes dancing
                        if pet.index("snail") != hobby.index("dancing"):
                            continue
                        # 14: Japanese plays chess
                        if nat.index("Japanese") != hobby.index("chess"):
                            continue
                        # 13: football player drinks orange juice
                        if hobby.index("football") != drink.index("orange juice"):
                            continue
                        # 11: reader next to fox owner
                        if not _adjacent(hobby.index("reading"), pet.index("fox")):
                            continue
                        # 12: painter next to horse owner
                        if not _adjacent(hobby.index("painting"), pet.index("horse")):
                            continue
                        return nat, color, pet, drink, hobby
    raise ValueError("No solution found")


_solution = None


def _get_solution():
    global _solution
    if _solution is None:
        _solution = _solve()
    return _solution


def drinks_water():
    nat, _color, _pet, drink, _hobby = _get_solution()
    return nat[drink.index("water")]


def owns_zebra():
    nat, _color, pet, _drink, _hobby = _get_solution()
    return nat[pet.index("zebra")]
