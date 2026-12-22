import math

ALPHABET = "abcdefghijklmnopqrstuvwxyz"
M = len(ALPHABET)


def _check_key(a, b):
    if math.gcd(a, M) != 1:
        raise ValueError("a and m must be coprime.")


def encode(plain_text, a, b):
    _check_key(a, b)
    encrypted = []
    for char in plain_text:
        if char.isalpha():
            index = ALPHABET.index(char.lower())
            encrypted.append(ALPHABET[(a * index + b) % M])
        elif char.isdigit():
            encrypted.append(char)
    return " ".join(
        "".join(encrypted[i : i + 5]) for i in range(0, len(encrypted), 5)
    )


def decode(ciphered_text, a, b):
    _check_key(a, b)
    a_inv = pow(a, -1, M)
    decrypted = []
    for char in ciphered_text:
        if char.isalpha():
            index = ALPHABET.index(char.lower())
            decrypted.append(ALPHABET[(a_inv * (index - b)) % M])
        elif char.isdigit():
            decrypted.append(char)
    return "".join(decrypted)