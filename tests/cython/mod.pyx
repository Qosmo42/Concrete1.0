def add_ints(int a, int b):
    return a + b

def sum_loop(int n):
    cdef int s = 0
    cdef int i
    for i in range(n):
        s += i
    return s

def check_key(str s):
    cdef bytes b = s.encode()
    cdef int h = 7
    for ch in b:
        h = (h * 31 + ch) % 9973
    return h == 4242

def greet(str name):
    return "hello " + name

cdef class Counter:
    cdef int v
    def __init__(self):
        self.v = 0
    def bump(self, int by):
        self.v += by
        return self.v
