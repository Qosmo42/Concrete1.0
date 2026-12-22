import math


def _check_coprime(a, m=26):
    if math.gcd(a, m) != 1:
        raise ValueError("a and m must be coprime.")


def encode(plain_text, a, b):
    _check_coprime(a)
    result = []
    for ch in plain_text.lower():
        if ch.isalpha() and 'a' <= ch <= 'z':
            x = ord(ch) - ord('a')
            result.append(chr((a * x + b) % 26 + ord('a')))
        elif ch.isdigit():
            result.append(ch)
        # spaces and punctuation excluded
    encoded = ''.join(result)
    return ' '.join(encoded[i:i+5] for i in range(0, len(encoded), 5))


def decode(ciphered_text, a, b):
    _check_coprime(a)
    a_inv = pow(a, -1, 26)
    result = []
    for ch in ciphered_text.lower():
        if ch.isalpha() and 'a' <= ch <= 'z':
            y = ord(ch) - ord('a')
            result.append(chr((a_inv * (y - b)) % 26 + ord('a')))
        elif ch.isdigit():
            result.append(ch)
        # spaces excluded
    return ''.join(result)
