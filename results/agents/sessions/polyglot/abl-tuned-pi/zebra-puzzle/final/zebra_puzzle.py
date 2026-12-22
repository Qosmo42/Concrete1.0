import itertools

COLORS = ["red", "green", "ivory", "yellow", "blue"]
NATIONALITIES = ["Englishman", "Spaniard", "Ukrainian", "Japanese", "Norwegian"]
PETS = ["dog", "snail", "fox", "horse", "zebra"]
DRINKS = ["coffee", "tea", "milk", "orange juice", "water"]
HOBBIES = ["dancing", "painting", "reading", "football", "chess"]


def _adjacent(a, b):
    return abs(a - b) == 1


def _solve():
    # Colors: green immediately right of ivory
    color_perms = [
        p for p in itertools.permutations(COLORS)
        if p.index("green") == p.index("ivory") + 1
    ]
    # Nationalities: Norwegian in first house
    nation_perms = [
        p for p in itertools.permutations(NATIONALITIES)
        if p[0] == "Norwegian"
    ]
    drink_perms = list(itertools.permutations(DRINKS))
    hobby_perms = list(itertools.permutations(HOBBIES))
    pet_perms = list(itertools.permutations(PETS))

    for colors in color_perms:
        for nations in nation_perms:
            # Englishman in red house
            if nations.index("Englishman") != colors.index("red"):
                continue
            # Norwegian next to blue house
            if not _adjacent(nations.index("Norwegian"), colors.index("blue")):
                continue
            for drinks in drink_perms:
                # Green house drinks coffee; middle house drinks milk
                if drinks[colors.index("green")] != "coffee":
                    continue
                if drinks[2] != "milk":
                    continue
                # Ukrainian drinks tea
                if drinks[nations.index("Ukrainian")] != "tea":
                    continue
                for hobbies in hobby_perms:
                    # Yellow house is a painter; Japanese plays chess
                    if hobbies[colors.index("yellow")] != "painting":
                        continue
                    if hobbies[nations.index("Japanese")] != "chess":
                        continue
                    # Person who plays football drinks orange juice
                    if hobbies.index("football") != drinks.index("orange juice"):
                        continue
                    for pets in pet_perms:
                        # Spaniard owns the dog
                        if pets[nations.index("Spaniard")] != "dog":
                            continue
                        # Snail owner likes dancing
                        if pets.index("snail") != hobbies.index("dancing"):
                            continue
                        # Reader lives next to fox owner
                        if not _adjacent(hobbies.index("reading"), pets.index("fox")):
                            continue
                        # Painter's house next to horse house
                        if not _adjacent(hobbies.index("painting"), pets.index("horse")):
                            continue
                        return nations, drinks, pets
    raise ValueError("No solution found")


_solution = None


def _get_solution():
    global _solution
    if _solution is None:
        _solution = _solve()
    return _solution


def drinks_water():
    nations, drinks, _pets = _get_solution()
    return nations[drinks.index("water")]


def owns_zebra():
    nations, _drinks, pets = _get_solution()
    return nations[pets.index("zebra")]
