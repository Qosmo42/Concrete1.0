def schedule(jobs, bays):
    bays = sorted(bays, key=lambda b: b["id"])
    caps = {b["id"]: set(b["caps"]) for b in bays}
    all_caps = set().union(*caps.values()) if caps else set()
    unsched = sorted(j["id"] for j in jobs if j["needs"] not in all_caps)
    todo = [j for j in jobs if j["needs"] in all_caps]
    free_at = {b["id"]: 0 for b in bays}
    busy = {b["id"]: 0 for b in bays}
    out, t = [], 0
    while todo:
        for b in bays:
            bid = b["id"]
            if free_at[bid] > t:
                continue
            cand = [j for j in todo if j["release"] <= t and j["needs"] in caps[bid]]
            if not cand:
                continue
            j = min(cand, key=lambda j: (-j["priority"], j["release"], j["id"]))
            todo.remove(j)
            out.append({"id": j["id"], "bay": bid, "start": t, "end": t + j["hours"]})
            free_at[bid] = t + j["hours"]
            busy[bid] += j["hours"]
        events = [v for v in free_at.values() if v > t] + [j["release"] for j in todo if j["release"] > t]
        if not events:
            break
        t = min(events)
    out.sort(key=lambda a: (a["start"], a["bay"]))
    mk = max((a["end"] for a in out), default=0)
    util = {bid: (round(busy[bid] / mk * 100, 1) if mk else 0.0) for bid in free_at}
    return {"assignments": out, "makespan": mk, "unschedulable": unsched, "utilization": util}
