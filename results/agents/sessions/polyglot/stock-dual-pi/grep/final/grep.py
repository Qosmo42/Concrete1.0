def grep(pattern, flags, files):
    flag_set = set()
    if flags:
        for token in flags.split():
            for ch in token.lstrip("-"):
                flag_set.add(ch)
    use_n = "n" in flag_set
    use_l = "l" in flag_set
    use_i = "i" in flag_set
    use_v = "v" in flag_set
    use_x = "x" in flag_set

    pat = pattern.lower() if use_i else pattern
    multiple = len(files) > 1
    out = []

    for fname in files:
        with open(fname) as f:
            lines = f.read().splitlines()
        matched_any = False
        file_lines = []
        for idx, line in enumerate(lines, 1):
            hay = line.lower() if use_i else line
            matched = (hay == pat) if use_x else (pat in hay)
            if use_v:
                matched = not matched
            if matched:
                matched_any = True
                prefix = ""
                if multiple:
                    prefix += f"{fname}:"
                if use_n:
                    prefix += f"{idx}:"
                file_lines.append(prefix + line + "\n")
        if use_l:
            if matched_any:
                out.append(fname + "\n")
        else:
            out.extend(file_lines)
    return "".join(out)
