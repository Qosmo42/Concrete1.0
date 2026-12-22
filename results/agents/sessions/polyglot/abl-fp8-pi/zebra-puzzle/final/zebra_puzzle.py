import itertools

COLORS = ["red", "green", "ivory", "yellow", "blue"]
NATIONALITIES = ["Englishman", "Spaniard", "Ukrainian", "Norwegian", "Japanese"]
PETS = ["dog", "snail", "fox", "horse", "zebra"]
DRINKS = ["coffee", "tea", "milk", "orange juice", "water"]
HOBBIES = ["dancing", "painting", "reading", "football", "chess"]

# house tuple: (color, nationality, pet, drink, hobby)

def _consistent(assign):
    # assign: list of tuples for houses 0..len-1 (contiguous from left)
    n = len(assign)
    for i, h in enumerate(assign):
        color, nat, pet, drink, hobby = h
        if nat == "Englishman" and color != "red":
            return False
        if nat == "Spaniard" and pet != "dog":
            return False
        if color == "green" and drink != "coffee":
            return False
        if nat == "Ukrainian" and drink != "tea":
            return False
        if pet == "snail" and hobby != "dancing":
            return False
        if color == "yellow" and hobby != "painting":
            return False
        if i == 2 and drink != "milk":
            return False
        if i == 0 and nat != "Norwegian":
            return False
        if nat == "Norwegian" and i != 0:
            return False
        if hobby == "football" and drink != "orange juice":
            return False
        if nat == "Japanese" and hobby != "chess":
            return False
        # green immediately right of ivory
        if color == "green":
            if i == 0 or assign[i-1][0] != "ivory":
                return False
        if color == "ivory":
            if i == 4:
                return False
            if i+1 < n and assign[i+1][0] != "green":
                return False
        # Norwegian next to blue: house 0 must have blue neighbor (house1)
        if i == 0:
            # blue must be house1; if house1 assigned check, else ok (will be forced)
            if n > 1 and assign[1][0] != "blue":
                return False
        if color == "blue" and i != 1:
            # blue must be next to Norwegian (house0), so only house1
            return False
    # pair constraints when both assigned
    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            # reading next to fox
            if assign[i][4] == "reading" and assign[j][2] == "fox":
                if abs(i-j) != 1:
                    return False
            if assign[i][4] == "painting" and assign[j][2] == "horse":
                if abs(i-j) != 1:
                    return False
    # If reading assigned but fox not yet assigned, ensure a neighbor slot exists (not needed for correctness, pruning only)
    # If fox assigned but reading not yet, similar - skip
    return True


def _solve():
    solution = None
    # Precompute domains per house to prune
    def domains(i):
        colors = COLORS
        nats = NATIONALITIES
        pets = PETS
        drinks = DRINKS
        hobbies = HOBBIES
        if i == 0:
            nats = ["Norwegian"]
            colors = [c for c in colors if c != "blue"]  # blue is house1
            drinks = [d for d in drinks if d != "milk"]
        if i == 1:
            colors = ["blue"]
        if i == 2:
            drinks = ["milk"]
        return colors, nats, pets, drinks, hobbies

    def search(assign, used):
        nonlocal solution
        if solution is not None:
            return True
        if len(assign) == 5:
            if _consistent(assign):
                solution = list(assign)
                return True
            return False
        i = len(assign)
        colors, nats, pets, drinks, hobbies = domains(i)
        for color in colors:
            if color in used[0]:
                continue
            for nat in nats:
                if nat in used[1]:
                    continue
                for pet in pets:
                    if pet in used[2]:
                        continue
                    for drink in drinks:
                        if drink in used[3]:
                            continue
                        for hobby in hobbies:
                            if hobby in used[4]:
                                continue
                            assign.append((color, nat, pet, drink, hobby))
                            for k, v in enumerate((color, nat, pet, drink, hobby)):
                                used[k].add(v)
                            if _consistent(assign) and search(assign, used):
                                return True
                            for k, v in enumerate((color, nat, pet, drink, hobby)):
                                used[k].discard(v)
                            assign.pop()
        return False

    search([], [set() for _ in range(5)])
    return solution


_SOLUTION = _solve()


def drinks_water():
    for h in _SOLUTION:
        if h[3] == "water":
            return h[1]
    return None


def owns_zebra():
    for h in _SOLUTION:
        if h[2] == "zebra":
            return h[1]
    return None
