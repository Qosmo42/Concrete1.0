def key(session, name, email):
    return session, email.strip().lower()
