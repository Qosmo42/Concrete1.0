index = {}


def insert(number, part):
    index[number.replace("-", "").replace(" ", "").upper()] = part
