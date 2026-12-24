PIDS = {0x05: (1, "coolant_c", lambda a: a[0] - 40), 0x0C: (2, "rpm", lambda a: (a[0] * 256 + a[1]) / 4),
        0x0D: (1, "speed_kph", lambda a: a[0]), 0x11: (1, "throttle_pct", lambda a: round(a[0] * 100 / 255, 2)),
        0x2F: (1, "fuel_pct", lambda a: round(a[0] * 100 / 255, 2)), 0x46: (1, "ambient_c", lambda a: a[0] - 40)}


def decode_obd(frames):
    ecus, errors, state = {}, [], {}

    def finish(ecu, payload):
        if not payload or payload[0] != 0x41:
            return
        i = 1
        while i < len(payload):
            pid = payload[i]
            if pid not in PIDS:
                errors.append(f"UNKNOWN_PID:{ecu}:{pid:02X}")
                return
            n, name, f = PIDS[pid]
            ecus.setdefault(ecu, {})[name] = f(payload[i + 1:i + 1 + n])
            i += 1 + n

    for fr in frames:
        parts = fr.split()
        ecu = parts[0].upper()
        if not (0x7E8 <= int(ecu, 16) <= 0x7EF):
            continue
        b = [int(x, 16) for x in parts[1:]]
        kind = b[0] >> 4
        if kind == 3:
            continue
        if kind in (0, 1) and ecu in state:
            errors.append(f"INCOMPLETE:{ecu}")
            del state[ecu]
        if kind == 0:
            finish(ecu, b[1:1 + (b[0] & 0xF)])
        elif kind == 1:
            state[ecu] = {"len": ((b[0] & 0xF) << 8) | b[1], "data": b[2:8], "seq": 1}
        elif kind == 2:
            st = state.get(ecu)
            if st is None or (b[0] & 0xF) != st["seq"]:
                errors.append(f"SEQUENCE_ERROR:{ecu}")
                state.pop(ecu, None)
                continue
            st["data"] += b[1:8]
            st["seq"] = (st["seq"] + 1) % 16
            if len(st["data"]) >= st["len"]:
                finish(ecu, st["data"][:st["len"]])
                del state[ecu]
    for ecu in state:
        errors.append(f"INCOMPLETE:{ecu}")
    return {"ecus": ecus, "errors": errors}
