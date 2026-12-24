from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

CENT = Decimal("0.01")
BANDS = [("0-10", Decimal("0.00"), Decimal("10.00")), ("10.01-50", Decimal("10.01"), Decimal("50.00")),
         ("50.01-100", Decimal("50.01"), Decimal("100.00")), ("100.01-500", Decimal("100.01"), Decimal("500.00")),
         ("500.01+", Decimal("500.01"), None)]


def money(v) -> Decimal:
    if isinstance(v, Decimal):
        d = v
    elif isinstance(v, int):
        d = Decimal(v)
    else:
        s = str(v).replace("$", "").replace(",", "").strip()
        try:
            d = Decimal(s)
        except InvalidOperation:
            raise ValueError(f"bad amount {v!r}")
    if not d.is_finite():
        raise ValueError(f"bad amount {v!r}")
    return d.quantize(CENT, rounding=ROUND_HALF_UP)


def band_for(cost):
    c = money(cost)
    if c < 0:
        return None
    for name, lo, hi in BANDS:
        if c >= lo and (hi is None or c <= hi):
            return name
    return None


def summarize(rows):
    bands, skipped = {}, 0
    for r in rows:
        cost, retail, qty = money(r["cost"]), money(r["retail"]), int(r["qty"])
        if retail <= 0:
            skipped += 1
            continue
        b = bands.setdefault(band_for(cost), {"lines": 0, "retail": Decimal("0.00"), "gp": Decimal("0.00")})
        b["lines"] += 1
        b["retail"] += retail * qty
        b["gp"] += (retail - cost) * qty
    for b in bands.values():
        b["gp_pct"] = (b["gp"] / b["retail"] * 100).quantize(CENT, rounding=ROUND_HALF_UP)
    return {"bands": bands, "skipped": skipped}
