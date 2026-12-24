from decimal import Decimal, ROUND_HALF_UP

BREAKS = [(1, Decimal("0.00")), (10, Decimal("0.05")), (50, Decimal("0.10")), (100, Decimal("0.15"))]


def unit_price(list_price, qty):
    if qty < 1:
        raise ValueError("qty must be >= 1")
    price = Decimal(str(list_price))
    if price < 0:
        raise ValueError("price must be >= 0")
    d = Decimal("0")
    for min_qty, disc in BREAKS:
        if qty >= min_qty:
            d = disc
    return (price * (1 - d)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
