def grep(pattern, flags, files):
    # Parse flags: may be "" or space-separated like "-n -i -x" or combined "-ni"
    flag_chars = set()
    if flags:
        for token in flags.split():
            if token.startswith("-"):
                flag_chars.update(token[1:])
            else:
                flag_chars.add(token)

    show_line_numbers = "n" in flag_chars
    list_files = "l" in flag_chars
    case_insensitive = "i" in flag_chars
    invert = "v" in flag_chars
    whole_line = "x" in flag_chars

    search = pattern.lower() if case_insensitive else pattern
    multiple = len(files) > 1

    output = []

    for fname in files:
        with open(fname) as f:
            lines = f.readlines()

        file_has_match = False
        for lineno, raw_line in enumerate(lines, start=1):
            line = raw_line.rstrip("\r\n")
            haystack = line.lower() if case_insensitive else line
            if whole_line:
                matched = haystack == search
            else:
                matched = search in haystack
            if invert:
                matched = not matched
            if not matched:
                continue

            if list_files:
                file_has_match = True
                continue

            prefix = ""
            if multiple:
                prefix += f"{fname}:"
            if show_line_numbers:
                prefix += f"{lineno}:"
            output.append(f"{prefix}{line}\n")

        if list_files and file_has_match:
            output.append(f"{fname}\n")

    return "".join(output)
