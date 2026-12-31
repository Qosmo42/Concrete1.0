# cython: language_level=3
# algo_numeric.pyx -- typed cdef arithmetic and fixed-size C arrays.
#
# This module is deliberately written so that Cython emits real C control
# flow (while loops, integer division, shifts) rather than generic Python
# object calls, which is what stresses a decompiler's loop and type
# recovery.

DEF MATRIX_SIDE = 3
DEF MATRIX_LEN = 9


cdef int _gcd_int(int a, int b) nogil:
    cdef int t
    if a < 0:
        a = -a
    if b < 0:
        b = -b
    while b != 0:
        t = a % b
        a = b
        b = t
    return a


def gcd(int a, int b):
    """Euclid's algorithm on two typed C ints."""
    return _gcd_int(a, b)


def mod_pow(int base, int exponent, int modulus):
    """Repeated squaring; C ints throughout, so overflow wraps like C."""
    cdef long long result = 1
    cdef long long b
    if modulus <= 0:
        raise ValueError("mod_pow() needs a positive modulus")
    if exponent < 0:
        raise ValueError("mod_pow() needs a non-negative exponent")
    b = base % modulus
    while exponent > 0:
        if exponent & 1:
            result = (result * b) % modulus
        b = (b * b) % modulus
        exponent = exponent >> 1
    return <int>result


def matmul3x3(list left, list right):
    """3x3 integer matrix multiply over stack-allocated C arrays.

    The `cdef int m[9]` form is the interesting one for a decompiler: it
    becomes a bare array on the stack, addressed by constant offsets.
    """
    cdef int a[MATRIX_LEN]
    cdef int b[MATRIX_LEN]
    cdef int m[MATRIX_LEN]
    cdef int i, j, k
    cdef int acc
    cdef list out = []
    if len(left) != MATRIX_LEN or len(right) != MATRIX_LEN:
        raise ValueError("matmul3x3() expects two lists of 9 integers")
    for i in range(MATRIX_LEN):
        a[i] = <int>left[i]
        b[i] = <int>right[i]
        m[i] = 0
    for i in range(MATRIX_SIDE):
        for j in range(MATRIX_SIDE):
            acc = 0
            for k in range(MATRIX_SIDE):
                acc = acc + a[i * MATRIX_SIDE + k] * b[k * MATRIX_SIDE + j]
            m[i * MATRIX_SIDE + j] = acc
    for i in range(MATRIX_LEN):
        out.append(m[i])
    return out


def bit_count(unsigned int value):
    """Brian Kernighan's population count."""
    cdef unsigned int v = value
    cdef int n = 0
    while v:
        v = v & (v - 1)
        n = n + 1
    return n


def isqrt_newton(long long n):
    """Integer square root by Newton iteration, no floating point."""
    cdef long long x, y
    if n < 0:
        raise ValueError("isqrt_newton() of a negative number")
    if n < 2:
        return n
    x = n
    y = (x + n // x) // 2
    while y < x:
        x = y
        y = (x + n // x) // 2
    return x
