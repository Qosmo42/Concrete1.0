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

    multiple = len(files) > 1
    needle = pattern.lower() if case_insensitive else pattern

    output = []

    for fname in files:
        file_has_match = False
        with open(fname) as f:
            for lineno, raw_line in enumerate(f, start=1):
                # Strip trailing newline (and only newline) for matching/output handling
                if raw_line.endswith("\r\n"):
                    line = raw_line[:-2]
                elif raw_line.endswith("\n") or raw_line.endswith("\r"):
                    line = raw_line[:-1]
                else:
                    line = raw_line

                haystack = line.lower() if case_insensitive else line
                if whole_line:
                    matched = haystack == needle
                else:
                    matched = needle in haystack
                if invert:
                    matched = not matched
                if not matched:
                    continue

                if list_files:
                    file_has_match = True
                    break  # only need to know at least one match

                prefix = ""
                if multiple:
                    prefix += f"{fname}:"
                if show_line_numbers:
                    prefix += f"{lineno}:"
                output.append(f"{prefix}{line}\n")

        if list_files and file_has_match:
            output.append(f"{fname}\n")

    return "".join(output)
