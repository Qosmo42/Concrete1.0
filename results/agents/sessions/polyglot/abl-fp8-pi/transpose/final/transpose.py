def transpose(text):
    if not text:
        return ""
    rows = text.split("\n")
    max_len = max(len(r) for r in rows)
    out_rows = []
    for j in range(max_len):
        chars = []
        for i, row in enumerate(rows):
            if j < len(row):
                chars.append(row[j])
            else:
                chars.append(" ")
        # Trim trailing characters corresponding to missing (short) rows
        while chars and j >= len(rows[len(chars) - 1]):
            chars.pop()
        out_rows.append("".join(chars))
    return "\n".join(out_rows)
