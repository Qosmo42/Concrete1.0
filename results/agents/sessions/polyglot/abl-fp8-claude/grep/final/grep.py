def grep(pattern, flags, files):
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

    needle = pattern.lower() if case_insensitive else pattern
    multiple = len(files) > 1
    output = []

    for fname in files:
        with open(fname) as f:
            lines = f.readlines()

        matched_any = False
        file_output = []
        for lineno, raw_line in enumerate(lines, start=1):
            # Strip only trailing newline characters for matching/output content
            line = raw_line.rstrip("\r\n")
            haystack = line.lower() if case_insensitive else line
            if whole_line:
                is_match = haystack == needle
            else:
                is_match = needle in haystack
            if invert:
                is_match = not is_match
            if not is_match:
                continue
            matched_any = True
            if list_files:
                continue
            prefix = ""
            if multiple:
                prefix += f"{fname}:"
            if show_line_numbers:
                prefix += f"{lineno}:"
            file_output.append(f"{prefix}{line}\n")

        if list_files:
            if matched_any:
                output.append(f"{fname}\n")
        else:
            output.extend(file_output)

    return "".join(output)
