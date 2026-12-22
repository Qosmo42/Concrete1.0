def transpose(text):
    if text == "":
        return ""
    lines = text.split("\n")
    max_len = max(len(line) for line in lines)
    out_rows = []
    for col in range(max_len):
        chars = []
        for line in lines:
            if col < len(line):
                chars.append(line[col])
            else:
                chars.append(None)
        # Trim trailing missing cells, keep actual spaces and leading/internal missing as spaces
        while chars and chars[-1] is None:
            chars.pop()
        out_rows.append("".join(" " if c is None else c for c in chars))
    return "\n".join(out_rows)
