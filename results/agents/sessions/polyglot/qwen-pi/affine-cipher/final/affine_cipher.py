import math

ALPHABET = "abcdefghijklmnopqrstuvwxyz"
M = len(ALPHABET)


def _check_coprime(a, m):
    if math.gcd(a, m) != 1:
        raise ValueError("a and m must be coprime.")


def encode(plain_text, a, b):
    _check_coprime(a, M)

    encrypted = []
    for char in plain_text:
        if char.isalpha():
            i = ALPHABET.index(char.lower())
            encrypted.append(ALPHABET[(a * i + b) % M])
        elif char.isdigit():
            encrypted.append(char)

    return " ".join("".join(encrypted[i:i + 5]) for i in range(0, len(encrypted), 5))


def decode(ciphered_text, a, b):
    _check_coprime(a, M)

    a_inv = pow(a, -1, M)

    decrypted = []
    for char in ciphered_text:
        if char.isalpha():
            y = ALPHABET.index(char.lower())
            decrypted.append(ALPHABET[(a_inv * (y - b)) % M])
        elif char.isdigit():
            decrypted.append(char)

    return "".join(decrypted)