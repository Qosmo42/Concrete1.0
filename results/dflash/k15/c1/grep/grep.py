def grep(pattern, flags, files):
    flag_set = set()
    if flags:
        for token in flags.split():
            if token.startswith("-"):
                flag_set.update(token[1:])
            else:
                flag_set.add(token)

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
            lines = f.readlines()
        file_has_match = False
        for lineno, raw in enumerate(lines, start=1):
            line = raw.rstrip("\n").rstrip("\r") if raw.endswith("\n") or raw.endswith("\r") else raw
            # Only strip trailing newline characters, preserve other content
            # (rstrip above handles \r\n / \n; redo safely:)
            # Actually line already computed; keep as is.
            haystack = line.lower() if case_insensitive else line
            if whole_line:
                matched = haystack == needle
            else:
                matched = needle in haystack
            if invert:
                matched = not matched
            if not matched:
                continue
            file_has_match = True
            if list_files:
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
