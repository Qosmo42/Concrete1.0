import csv


def parse(line):
    return next(csv.reader([line], strict=True))
