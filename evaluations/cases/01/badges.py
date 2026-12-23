def names(lines: list[str]) -> list[str]:
    return [name for line in lines if (name := line.strip())]
