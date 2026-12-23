def _read(fetch):
    for attempt in range(3):
        try:
            return fetch()
        except TimeoutError:
            if attempt == 2:
                raise


def refresh(fetch, last):
    for _ in range(3):
        try:
            return _read(fetch)
        except TimeoutError:
            continue
    return last
