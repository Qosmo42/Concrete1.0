def clean(title):
    return title.strip()


def read_old(record):
    return clean(record["heading"])


def read(record):
    if record["version"] == 1:
        return read_old(record)
    return clean(record["title"])


def export(title):
    return {"version": 2, "title": clean(title)}
