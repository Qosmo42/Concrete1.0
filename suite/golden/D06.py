def writer_gp_pct(lines):
    retail = gp = 0.0
    for l in lines:
        if l["retail"] <= 0 or l["qty"] <= 0:
            continue
        retail += l["retail"] * l["qty"]
        gp += (l["retail"] - l["cost"]) * l["qty"]
    if retail == 0:
        return None
    return round(gp / retail * 100, 2)
