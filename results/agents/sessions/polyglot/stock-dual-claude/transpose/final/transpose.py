def transpose(text):
    if not text:
        return ""
    rows = text.split("\n")
    max_len = max(len(row) for row in rows)
    out_rows = []
    for col in range(max_len):
        # Last row that actually has a character in this column.
        last = max(i for i, row in enumerate(rows) if col < len(row))
        out_rows.append("".join(rows[i][col] if col < len(rows[i]) else " " for i in range(last + 1)))
    return "\n".join(out_rows)
