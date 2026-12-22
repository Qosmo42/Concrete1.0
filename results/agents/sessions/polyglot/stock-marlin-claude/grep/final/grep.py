def grep(pattern, flags, files):
    flag_set = set()
    if flags:
        for token in flags.split():
            if token.startswith("-"):
                flag_set.update(token[1:])
    show_line_numbers = "n" in flag_set
    list_files = "l" in flag_set
    case_insensitive = "i" in flag_set
    invert = "v" in flag_set
    whole_line = "x" in flag_set

    needle = pattern.lower() if case_insensitive else pattern
    multiple = len(files) > 1
    output = []

    for fname in files:
        with open(fname) as f:
            lines = f.read().splitlines()
        matched_any = False
        for idx, line in enumerate(lines, start=1):
            haystack = line.lower() if case_insensitive else line
            matched = (haystack == needle) if whole_line else (needle in haystack)
            if invert:
                matched = not matched
            if not matched:
                continue
            matched_any = True
            if list_files:
                break
            prefix = ""
            if multiple:
                prefix += f"{fname}:"
            if show_line_numbers:
                prefix += f"{idx}:"
            output.append(f"{prefix}{line}\n")
        if list_files and matched_any:
            output.append(f"{fname}\n")
    return "".join(output)
