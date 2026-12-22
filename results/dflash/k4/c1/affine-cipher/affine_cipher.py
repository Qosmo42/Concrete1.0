import math

M = 26


def _check_coprime(a):
    if math.gcd(a, M) != 1:
        raise ValueError("a and m must be coprime.")


def encode(plain_text, a, b):
    _check_coprime(a)
    result = []
    for ch in plain_text.lower():
        if "a" <= ch <= "z":
            result.append(chr(((ord(ch) - ord("a")) * a + b) % M + ord("a")))
        elif ch.isdigit():
            result.append(ch)
        # spaces and punctuation excluded
    encoded = "".join(result)
    return " ".join(encoded[i:i + 5] for i in range(0, len(encoded), 5))


def decode(ciphered_text, a, b):
    _check_coprime(a)
    a_inv = pow(a, -1, M)
    result = []
    for ch in ciphered_text.lower():
        if "a" <= ch <= "z":
            result.append(chr(((ord(ch) - ord("a")) - b) * a_inv % M + ord("a")))
        elif ch.isdigit():
            result.append(ch)
        # spaces excluded
    return "".join(result)
