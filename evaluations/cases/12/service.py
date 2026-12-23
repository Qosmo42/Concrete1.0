from catalog import index


def lookup(number):
    return index.get(number.replace(" ", "").upper())
