import math
import string

def _check_coprime(a, m=26):
    if math.gcd(a, m) != 1:
        raise ValueError("a and m must be coprime.")

def encode(plain_text, a, b):
    _check_coprime(a)
    result = []
    for ch in plain_text.lower():
        if ch.isalpha() and ch in string.ascii_lowercase:
            x = ord(ch) - ord('a')
            y = (a * x + b) % 26
            result.append(chr(y + ord('a')))
        elif ch.isdigit():
            result.append(ch)
        # else exclude spaces/punctuation
    encoded = ''.join(result)
    return ' '.join(encoded[i:i+5] for i in range(0, len(encoded), 5))

def decode(ciphered_text, a, b):
    _check_coprime(a)
    a_inv = pow(a, -1, 26)
    result = []
    for ch in ciphered_text.lower():
        if ch.isalpha() and ch in string.ascii_lowercase:
            y = ord(ch) - ord('a')
            x = (a_inv * (y - b)) % 26
            result.append(chr(x + ord('a')))
        elif ch.isdigit():
            result.append(ch)
        # exclude spaces/punctuation
    return ''.join(result)
