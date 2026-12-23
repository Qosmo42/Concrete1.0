from catalog import index


def find(number):
    return index.get(number.replace("-", "").upper())
