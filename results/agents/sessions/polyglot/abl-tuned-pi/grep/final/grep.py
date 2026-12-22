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

    search = pattern.lower() if case_insensitive else pattern
    multiple = len(files) > 1
    output = []

    for fname in files:
        with open(fname) as f:
            content = f.read()
        lines = content.splitlines()
        matched_any = False
        for lineno, line in enumerate(lines, start=1):
            haystack = line.lower() if case_insensitive else line
            if whole_line:
                is_match = haystack == search
            else:
                is_match = search in haystack
            if invert:
                is_match = not is_match
            if not is_match:
                continue
            matched_any = True
            if list_files:
                break
            prefix = ""
            if multiple:
                prefix += f"{fname}:"
            if show_line_numbers:
                prefix += f"{lineno}:"
            output.append(f"{prefix}{line}\n")
        if list_files and matched_any:
            output.append(f"{fname}\n")
    return "".join(output)
