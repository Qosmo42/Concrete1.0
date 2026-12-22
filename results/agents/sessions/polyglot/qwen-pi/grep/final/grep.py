def grep(pattern, flags, files):
    flag_list = flags.split()
    show_line_numbers = "-n" in flag_list
    show_filenames = "-l" in flag_list
    case_insensitive = "-i" in flag_list
    invert_match = "-v" in flag_list
    match_entire_line = "-x" in flag_list

    if case_insensitive:
        pattern = pattern.lower()

    output = []

    for filename in files:
        with open(filename) as f:
            lines = f.readlines()

        file_has_match = False

        for line_number, line in enumerate(lines, start=1):
            # Remove trailing newline for comparison
            line_content = line.rstrip("\n")

            if case_insensitive:
                search_line = line_content.lower()
            else:
                search_line = line_content

            # Determine if this line matches
            if match_entire_line:
                matches = search_line == pattern
            else:
                matches = pattern in search_line

            # Apply inversion
            if invert_match:
                matches = not matches

            if matches:
                file_has_match = True

                if show_filenames:
                    # -l takes precedence, just output filename once
                    output.append(filename)
                    break
                else:
                    prefix = ""
                    if len(files) > 1:
                        prefix += filename + ":"
                    if show_line_numbers:
                        prefix += str(line_number) + ":"
                    output.append(prefix + line_content)

    return "".join(line + "\n" for line in output)