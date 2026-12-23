def label(code):
    return {0: "Queued", 1: "Moving", 2: "Delivered"}.get(code, "Unknown")
