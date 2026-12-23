def preview(rows):
    return [(row["site"], row["date"], row["species"]) for row in rows]
