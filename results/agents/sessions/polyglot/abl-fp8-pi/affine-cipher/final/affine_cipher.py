import math

def _check(a):
    if math.gcd(a, 26) != 1:
        raise ValueError("a and m must be coprime.")

def encode(plain_text, a, b):
    _check(a)
    result = []
    for ch in plain_text.lower():
        if 'a' <= ch <= 'z':
            result.append(chr(((ord(ch) - 97) * a + b) % 26 + 97))
        elif ch.isdigit():
            result.append(ch)
        # else exclude
    s = ''.join(result)
    return ' '.join(s[i:i+5] for i in range(0, len(s), 5))

def decode(ciphered_text, a, b):
    _check(a)
    inv = pow(a, -1, 26)
    result = []
    for ch in ciphered_text.lower():
        if 'a' <= ch <= 'z':
            result.append(chr(((ord(ch) - 97 - b) * inv) % 26 + 97))
        elif ch.isdigit():
            result.append(ch)
    return ''.join(result)
