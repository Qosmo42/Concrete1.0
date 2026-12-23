def apply(audit, latest, batch):
    for operation, clip, revision, title in batch:
        if operation in audit:
            continue
        audit.add(operation)
        if clip not in latest or revision > latest[clip][0]:
            latest[clip] = revision, title
