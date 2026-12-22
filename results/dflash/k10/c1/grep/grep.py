def grep(pattern, flags, files):
    flag_set = set()
    if flags:
        for token in flags.split():
            if token.startswith("-"):
                flag_set.update(token[1:])
            else:
                flag_set.add(token)

    show_line_numbers = "n" in flag_set
    files_only = "l" in flag_set
    case_insensitive = "i" in flag_set
    invert = "v" in flag_set
    whole_line = "x" in flag_set

    needle = pattern.lower() if case_insensitive else pattern
    multiple = len(files) > 1
    output = []

    for filename in files:
        with open(filename) as f:
            lines = f.readlines()
        file_has_match = False
        for lineno, raw in enumerate(lines, start=1):
            line = raw.rstrip("\n").rstrip("\r") if raw.endswith(("\n", "\r")) else raw
            # Remove only trailing newline characters, preserve other content
            if raw.endswith("\n"):
                line = raw[:-1]
                if line.endswith("\r"):
                    line = line[:-1]
            haystack = line.lower() if case_insensitive else line
            if whole_line:
                matched = haystack == needle
            else:
                matched = needle in haystack
            if invert:
                matched = not matched
            if not matched:
                continue
            if files_only:
                file_has_match = True
                continue
            prefix = ""
            if multiple:
                prefix += f"{filename}:"
            if show_line_numbers:
                prefix += f"{lineno}:"
            output.append(f"{prefix}{line}\n")
        if files_only and file_has_match:
            output.append(f"{filename}\n")
    return "".join(output)
