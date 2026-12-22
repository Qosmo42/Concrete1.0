def grep(pattern, flags, files):
    flag_list = flags.split()
    show_line_numbers = "-n" in flag_list
    show_file_names = "-l" in flag_list
    case_insensitive = "-i" in flag_list
    invert_match = "-v" in flag_list
    match_entire_line = "-x" in flag_list

    if case_insensitive:
        pattern = pattern.lower()

    output = []
    for filename in files:
        with open(filename) as f:
            for line_number, line in enumerate(f, start=1):
                line = line.rstrip("\n")
                subject = line.lower() if case_insensitive else line
                if match_entire_line:
                    matched = subject == pattern
                else:
                    matched = pattern in subject
                if invert_match:
                    matched = not matched

                if not matched:
                    continue

                if show_file_names:
                    output.append(filename)
                    break

                prefix = ""
                if len(files) > 1:
                    prefix += filename + ":"
                if show_line_numbers:
                    prefix += str(line_number) + ":"
                output.append(prefix + line)

    return "".join(line + "\n" for line in output)