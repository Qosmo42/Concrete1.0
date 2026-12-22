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
    for byte in bytes_:
        in_progress = True
        value = (value << 7) | (byte & 0x7F)
        if not (byte & 0x80):
            result.append(value)
            value = 0
            in_progress = False
    if in_progress:
        raise ValueError("incomplete sequence")
    return result
