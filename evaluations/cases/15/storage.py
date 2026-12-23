def save(db, mirror, card):
    db.write(card)
    mirror.write_v1(card)


def restore(backup, db):
    if backup.version == 1:
        return db.restore(decode_old(backup.data))
    return db.restore(backup.data)


def decode_old(data):
    return {"title": data["name"]}
