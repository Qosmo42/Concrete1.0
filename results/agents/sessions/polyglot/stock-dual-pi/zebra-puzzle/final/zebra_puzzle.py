import itertools

COLORS = ["red", "green", "ivory", "yellow", "blue"]
NATIONALITIES = ["Englishman", "Spaniard", "Ukrainian", "Norwegian", "Japanese"]
PETS = ["dog", "snail", "fox", "horse", "zebra"]
DRINKS = ["coffee", "tea", "milk", "orange juice", "water"]
HOBBIES = ["dancing", "painting", "reading", "football", "chess"]

_solution = None


def _solve():
    global _solution
    if _solution is not None:
        return _solution

    houses = [None] * 5  # each: (color, nationality, pet, drink, hobby)

    def same_house_ok(h):
        color, nat, pet, drink, hobby = h
        if nat == "Englishman" and color != "red":
            return False
        if color == "red" and nat != "Englishman":
            return False
        if nat == "Spaniard" and pet != "dog":
            return False
        if pet == "dog" and nat != "Spaniard":
            return False
        if color == "green" and drink != "coffee":
            return False
        if drink == "coffee" and color != "green":
            return False
        if nat == "Ukrainian" and drink != "tea":
            return False
        if drink == "tea" and nat != "Ukrainian":
            return False
        if pet == "snail" and hobby != "dancing":
            return False
        if hobby == "dancing" and pet != "snail":
            return False
        if color == "yellow" and hobby != "painting":
            return False
        if hobby == "painting" and color != "yellow":
            return False
        if hobby == "football" and drink != "orange juice":
            return False
        if drink == "orange juice" and hobby != "football":
            return False
        if nat == "Japanese" and hobby != "chess":
            return False
        if hobby == "chess" and nat != "Japanese":
            return False
        return True

    def adjacent_ok(i):
        # check constraints between houses[i] and houses[i-1]
        a, b = houses[i - 1], houses[i]
        # green immediately right of ivory
        if b[0] == "green" and a[0] != "ivory":
            return False
        if a[0] == "ivory" and b[0] != "green":
            return False
        # reading next to fox
        if (a[4] == "reading") != (b[2] == "fox") and False:
            pass
        # If one is reading, other must be fox, and vice versa (for adjacent pair)
        # Actually only need: if a is reading then b must be fox OR a's other neighbor is fox.
        # So can't decide solely on this pair unless it's edge house.
        # Handle edge cases below in final check / when i==1 for house0.
        # painter next to horse similarly.
        return True

    def dfs(i, used_c, used_n, used_p, used_d, used_h):
        global _solution
        if i == 5:
            # final checks
            # green right of ivory (already enforced, but verify)
            for idx, h in enumerate(houses):
                if h[0] == "green" and (idx == 0 or houses[idx - 1][0] != "ivory"):
                    return False
                if h[0] == "ivory" and (idx == 4 or houses[idx + 1][0] != "green"):
                    return False
            # Norwegian next to blue
            nor_idx = next(idx for idx, h in enumerate(houses) if h[1] == "Norwegian")
            blue_idx = next(idx for idx, h in enumerate(houses) if h[0] == "blue")
            if abs(nor_idx - blue_idx) != 1:
                return False
            # reading next to fox
            r_idx = next(idx for idx, h in enumerate(houses) if h[4] == "reading")
            f_idx = next(idx for idx, h in enumerate(houses) if h[2] == "fox")
            if abs(r_idx - f_idx) != 1:
                return False
            # painter next to horse
            p_idx = next(idx for idx, h in enumerate(houses) if h[4] == "painting")
            ho_idx = next(idx for idx, h in enumerate(houses) if h[2] == "horse")
            if abs(p_idx - ho_idx) != 1:
                return False
            _solution = list(houses)
            return True

        for color in COLORS:
            if color in used_c:
                continue
            for nat in NATIONALITIES:
                if nat in used_n:
                    continue
                # Norwegian first house
                if i == 0 and nat != "Norwegian":
                    continue
                if i != 0 and nat == "Norwegian":
                    continue
                # Norwegian next to blue: house1 must be blue
                if i == 1 and color != "blue":
                    continue
                if i != 1 and color == "blue":
                    # blue could only be house1 given Norwegian at 0 and adjacency
                    continue
                for pet in PETS:
                    if pet in used_p:
                        continue
                    for drink in DRINKS:
                        if drink in used_d:
                            continue
                        if i == 2 and drink != "milk":
                            continue
                        if i != 2 and drink == "milk":
                            continue
                        for hobby in HOBBIES:
                            if hobby in used_h:
                                continue
                            h = (color, nat, pet, drink, hobby)
                            if not same_house_ok(h):
                                continue
                            if color == "ivory" and i == 4:
                                continue
                            houses[i] = h
                            if i > 0 and not adjacent_ok(i):
                                houses[i] = None
                                continue
                            if dfs(i + 1, used_c | {color}, used_n | {nat},
                                   used_p | {pet}, used_d | {drink}, used_h | {hobby}):
                                return True
                            houses[i] = None
        return False

    dfs(0, set(), set(), set(), set(), set())
    return _solution


def drinks_water():
    sol = _solve()
    for h in sol:
        if h[3] == "water":
            return h[1]
    return None


def owns_zebra():
    sol = _solve()
    for h in sol:
        if h[2] == "zebra":
            return h[1]
    return None
