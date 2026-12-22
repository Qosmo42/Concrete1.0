def transpose(text):
    if not text:
        return ""
    rows = text.split("\n")
    max_len = max(len(r) for r in rows)
    out_rows = []
    for j in range(max_len):
        # last row index that actually has a character at column j
        last = -1
        for i, r in enumerate(rows):
            if j < len(r):
                last = i
        if last == -1:
            continue
        out_rows.append("".join(rows[i][j] if j < len(rows[i]) else " " for i in range(last + 1)))
    return "\n".join(out_rows)
