def recent(fetch, limit):
    token = None
    output = []
    while len(output) < limit:
        remaining = limit - len(output)
        rows, token = fetch(token, remaining)
        output.extend(rows)
        if not token or len(rows) < remaining:
            break
    return output[:limit]
