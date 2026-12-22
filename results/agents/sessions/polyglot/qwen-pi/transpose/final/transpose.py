def transpose(text):
    if not text:
        return ""

    lines = text.split("\n")
    width = max(len(line) for line in lines)

    result = []
    for col in range(width):
        row = []
        for line in lines:
            if col < len(line):
                row.append(line[col])
            else:
                # Pad shorter rows on the left with spaces so that all
                # characters, including trailing spaces, are preserved.
                row.append(" ")
        result.append("".join(row))

    # Remove trailing spaces from each output row, except when the row
    # consists entirely of spaces (those spaces are significant).
    return "\n".join(row.rstrip() if row.strip() else row for row in result)
