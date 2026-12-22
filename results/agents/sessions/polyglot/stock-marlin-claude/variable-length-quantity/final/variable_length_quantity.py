def encode(numbers):
    result = []
    for number in numbers:
        if number < 0:
            raise ValueError("cannot encode negative number")
        # Collect 7-bit groups, least significant first
        groups = []
        n = number
        while True:
            groups.append(n & 0x7F)
            n >>= 7
            if n == 0:
                break
        # Emit most significant first; set continuation bit on all but last
        for i, group in enumerate(reversed(groups)):
            if i < len(groups) - 1:
                result.append(group | 0x80)
            else:
                result.append(group)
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
