from itertools import permutations

_COLORS = ["red", "green", "ivory", "yellow", "blue"]
_NATIONALITIES = ["Englishman", "Spaniard", "Ukrainian", "Norwegian", "Japanese"]
_DRINKS = ["coffee", "tea", "milk", "orange juice", "water"]
_PETS = ["dog", "fox", "snail", "horse", "zebra"]
_HOBBIES = ["dancing", "painting", "reading", "football", "chess"]


def _solve():
    for colors in permutations(_COLORS):
        green = colors.index("green")
        if green == 0 or colors[green - 1] != "ivory":
            continue
        for nats in permutations(_NATIONALITIES):
            if nats[0] != "Norwegian":
                continue
            if colors[nats.index("Englishman")] != "red":
                continue
            if colors[1] != "blue":  # Norwegian (house 0) next to blue
                continue
            for drinks in permutations(_DRINKS):
                if drinks[2] != "milk":
                    continue
                if drinks[green] != "coffee":
                    continue
                if drinks[nats.index("Ukrainian")] != "tea":
                    continue
                for pets in permutations(_PETS):
                    if pets[nats.index("Spaniard")] != "dog":
                        continue
                    for hobbies in permutations(_HOBBIES):
                        if hobbies[pets.index("snail")] != "dancing":
                            continue
                        if hobbies[colors.index("yellow")] != "painting":
                            continue
                        if hobbies[nats.index("Japanese")] != "chess":
                            continue
                        if drinks[hobbies.index("football")] != "orange juice":
                            continue
                        if abs(hobbies.index("reading") - pets.index("fox")) != 1:
                            continue
                        if abs(hobbies.index("painting") - pets.index("horse")) != 1:
                            continue
                        return [
                            {
                                "color": colors[i],
                                "nationality": nats[i],
                                "drink": drinks[i],
                                "pet": pets[i],
                                "hobby": hobbies[i],
                            }
                            for i in range(5)
                        ]
    return None


_SOLUTION = None


def _get_solution():
    global _SOLUTION
    if _SOLUTION is None:
        _SOLUTION = _solve()
    return _SOLUTION


def drinks_water():
    for house in _get_solution():
        if house["drink"] == "water":
            return house["nationality"]
    return None


def owns_zebra():
    for house in _get_solution():
        if house["pet"] == "zebra":
            return house["nationality"]
    return None
