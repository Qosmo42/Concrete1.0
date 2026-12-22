def transpose(text):
    if text == "":
        return ""
    rows = text.split("\n")
    if not rows:
        return ""
    max_len = max(len(r) for r in rows)
    out_rows = []
    for col in range(max_len):
        # last row index that actually has a character at this column
        last = -1
        for i, r in enumerate(rows):
            if len(r) > col:
                last = i
        if last == -1:
            continue
        out_rows.append("".join(rows[i][col] if len(rows[i]) > col else " " for i in range(last + 1)))
    return "\n".join(out_rows)
