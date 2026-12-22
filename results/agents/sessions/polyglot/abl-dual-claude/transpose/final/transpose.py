def transpose(text):
    if not text:
        return ""
    rows = text.split("\n")
    if not rows:
        return ""
    max_len = max(len(row) for row in rows)
    result = []
    for col in range(max_len):
        # Last row that actually has a character at this column.
        last = -1
        for i, row in enumerate(rows):
            if len(row) > col:
                last = i
        if last == -1:
            continue
        result.append("".join(
            rows[i][col] if len(rows[i]) > col else " "
            for i in range(last + 1)
        ))
    return "\n".join(result)
