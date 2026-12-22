def grep(pattern, flags, files):
    # Parse flags: string like "-n -i -x" or "" ; also handle combined? e.g. "-ni"
    flag_chars = set()
    if flags:
        for token in flags.split():
            if token.startswith("-"):
                flag_chars.update(token[1:])
            else:
                flag_chars.add(token)
    n = "n" in flag_chars
    l = "l" in flag_chars
    i = "i" in flag_chars
    v = "v" in flag_chars
    x = "x" in flag_chars

    needle = pattern.lower() if i else pattern
    out = []
    multi = len(files) > 1
    for fname in files:
        with open(fname) as f:
            lines = f.readlines()
        matched_any = False
        for idx, raw in enumerate(lines, 1):
            line = raw.rstrip("\n")
            # Also strip trailing \r? keep simple
            hay = line.lower() if i else line
            if x:
                is_match = hay == needle
            else:
                is_match = needle in hay
            if v:
                is_match = not is_match
            if not is_match:
                continue
            matched_any = True
            if l:
                continue
            prefix = ""
            if multi:
                prefix += f"{fname}:"
            if n:
                prefix += f"{idx}:"
            out.append(prefix + line + "\n")
        if l and matched_any:
            out.append(f"{fname}\n")
    return "".join(out)
