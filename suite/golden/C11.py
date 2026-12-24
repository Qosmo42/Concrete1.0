import time


def send_with_retry(send, message, retries=3, base_delay=0.5, sleep=time.sleep):
    if retries < 0:
        raise ValueError("retries must be >= 0")
    for attempt in range(retries + 1):
        try:
            if send(message) is True:
                return True
        except Exception:
            pass
        if attempt < retries:
            sleep(base_delay * 2 ** attempt)
    return False


def format_duration(ms):
    if isinstance(ms, bool) or not isinstance(ms, int):
        raise TypeError("ms must be an int")
    if ms < 0:
        raise ValueError("ms must be >= 0")
    if ms < 1000:
        return f"{ms}ms"
    if ms < 60000:
        return f"{ms // 1000}.{(ms % 1000) // 100}s"
    s = ms // 1000
    h, rem = divmod(s, 3600)
    m, s = divmod(rem, 60)
    return f"{h}h {m:02d}m {s:02d}s" if h else f"{m}m {s:02d}s"
