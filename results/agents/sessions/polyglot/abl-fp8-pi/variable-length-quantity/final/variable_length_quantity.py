def encode(numbers):
    result = []
    for number in numbers:
        if number == 0:
            result.append(0)
            continue
        chunks = []
        n = number
        while n > 0:
            chunks.append(n & 0x7F)
            n >>= 7
        chunks.reverse()
        for i, chunk in enumerate(chunks):
            if i < len(chunks) - 1:
                result.append(chunk | 0x80)
            else:
                result.append(chunk)
    return result


def decode(bytes_):
    result = []
    value = 0
    in_progress = False
    for b in bytes_:
        in_progress = True
        value = (value << 7) | (b & 0x7F)
        if not (b & 0x80):
            result.append(value)
            value = 0
            in_progress = False
    if in_progress:
        raise ValueError("incomplete sequence")
    return result
