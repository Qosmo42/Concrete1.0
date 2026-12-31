# cython: language_level=3
def add_ints(int a, int b):
    return a + b

def sum_list(list values):
    cdef long total = 0
    cdef int i
    for i in range(len(values)):
        total += values[i]
    return total

def classify(int n):
    if n < 0:
        return "neg"
    elif n == 0:
        return "zero"
    elif n < 10:
        return "small"
    return "big"
