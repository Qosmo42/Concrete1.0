def transpose(text):
    if text == "":
        return ""
    lines = text.split("\n")
    max_len = max(len(line) for line in lines)
    result = []
    for col in range(max_len):
        # Last row that actually has a character at this column
        last = -1
        for i, line in enumerate(lines):
            if col < len(line):
                last = i
        if last == -1:
            continue
        row_chars = []
        for i in range(last + 1):
            if col < len(lines[i]):
                row_chars.append(lines[i][col])
            else:
                row_chars.append(" ")
        result.append("".join(row_chars))
    return "\n".join(result)
