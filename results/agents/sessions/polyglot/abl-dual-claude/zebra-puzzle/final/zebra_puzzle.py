from itertools import permutations

_COLORS = ("red", "green", "ivory", "yellow", "blue")
_NATIONALITIES = ("Englishman", "Spaniard", "Ukrainian", "Norwegian", "Japanese")
_PETS = ("dog", "snail", "fox", "horse", "zebra")
_DRINKS = ("coffee", "tea", "milk", "orange juice", "water")
_HOBBIES = ("dancing", "painting", "reading", "football", "chess")

_solution = None


def _adjacent(a, b):
    return abs(a - b) == 1


def _solve():
    global _solution
    if _solution is not None:
        return _solution

    for colors in permutations(_COLORS):
        # 6: green immediately to the right of ivory
        if colors.index("green") != colors.index("ivory") + 1:
            continue
        # 15 will be checked with nationalities; 10 fixes Norwegian at 0

        for nationalities in permutations(_NATIONALITIES):
            # 10: Norwegian in first house
            if nationalities[0] != "Norwegian":
                continue
            # 2: Englishman in red house
            if nationalities[colors.index("red")] != "Englishman":
                continue
            # 15: Norwegian next to blue house
            if not _adjacent(0, colors.index("blue")):
                continue

            for drinks in permutations(_DRINKS):
                # 9: middle house drinks milk
                if drinks[2] != "milk":
                    continue
                # 4: green house drinks coffee
                if drinks[colors.index("green")] != "coffee":
                    continue
                # 5: Ukrainian drinks tea
                if drinks[nationalities.index("Ukrainian")] != "tea":
                    continue

                for pets in permutations(_PETS):
                    # 3: Spaniard owns dog
                    if pets[nationalities.index("Spaniard")] != "dog":
                        continue

                    for hobbies in permutations(_HOBBIES):
                        # 8: yellow house is a painter
                        if hobbies[colors.index("yellow")] != "painting":
                            continue
                        # 7: snail owner likes dancing
                        if hobbies[pets.index("snail")] != "dancing":
                            continue
                        # 13: football player drinks orange juice
                        if drinks[hobbies.index("football")] != "orange juice":
                            continue
                        # 14: Japanese plays chess
                        if hobbies[nationalities.index("Japanese")] != "chess":
                            continue
                        # 11: reading next to fox owner
                        if not _adjacent(hobbies.index("reading"), pets.index("fox")):
                            continue
                        # 12: painter next to horse owner
                        if not _adjacent(hobbies.index("painting"), pets.index("horse")):
                            continue

                        _solution = (nationalities, pets, drinks)
                        return _solution
    raise ValueError("No solution found")


def drinks_water():
    nationalities, _pets, drinks = _solve()
    return nationalities[drinks.index("water")]


def owns_zebra():
    nationalities, pets, _drinks = _solve()
    return nationalities[pets.index("zebra")]
