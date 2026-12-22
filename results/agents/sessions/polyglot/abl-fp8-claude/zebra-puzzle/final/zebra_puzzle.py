import itertools

_COLORS = ("red", "green", "ivory", "yellow", "blue")
_NATIONALITIES = ("Englishman", "Spaniard", "Ukrainian", "Norwegian", "Japanese")
_PETS = ("dog", "snail", "fox", "horse", "zebra")
_DRINKS = ("coffee", "tea", "milk", "orange juice", "water")
_HOBBIES = ("dancing", "painting", "reading", "football", "chess")


def _adjacent(a, b):
    return abs(a - b) == 1


def _solve():
    # Colors: green immediately right of ivory
    color_perms = [
        p for p in itertools.permutations(_COLORS)
        if p.index("green") == p.index("ivory") + 1
    ]
    # Nationalities: Norwegian in first house
    nat_perms = [
        p for p in itertools.permutations(_NATIONALITIES)
        if p[0] == "Norwegian"
    ]
    # Drinks: milk in middle house
    drink_perms = [
        p for p in itertools.permutations(_DRINKS) if p[2] == "milk"
    ]

    for colors in color_perms:
        for nats in nat_perms:
            # Englishman in red house
            if colors.index("red") != nats.index("Englishman"):
                continue
            # Norwegian next to blue house
            if not _adjacent(nats.index("Norwegian"), colors.index("blue")):
                continue
            for drinks in drink_perms:
                # Green house drinks coffee
                if drinks[colors.index("green")] != "coffee":
                    continue
                # Ukrainian drinks tea
                if drinks[nats.index("Ukrainian")] != "tea":
                    continue
                for pets in itertools.permutations(_PETS):
                    # Spaniard owns dog
                    if pets[nats.index("Spaniard")] != "dog":
                        continue
                    for hobbies in itertools.permutations(_HOBBIES):
                        # Yellow house is a painter
                        if hobbies[colors.index("yellow")] != "painting":
                            continue
                        # Snail owner likes dancing
                        if hobbies[pets.index("snail")] != "dancing":
                            continue
                        # Football player drinks orange juice
                        if drinks[hobbies.index("football")] != "orange juice":
                            continue
                        # Japanese plays chess
                        if hobbies[nats.index("Japanese")] != "chess":
                            continue
                        # Reader next to fox owner
                        if not _adjacent(hobbies.index("reading"), pets.index("fox")):
                            continue
                        # Painter next to horse owner
                        if not _adjacent(hobbies.index("painting"), pets.index("horse")):
                            continue
                        return nats, pets, drinks
    raise ValueError("No solution found")


_SOLUTION = _solve()


def drinks_water():
    nats, _pets, drinks = _SOLUTION
    return nats[drinks.index("water")]


def owns_zebra():
    nats, pets, _drinks = _SOLUTION
    return nats[pets.index("zebra")]
