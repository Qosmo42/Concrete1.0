from datetime import date
from decimal import Decimal, InvalidOperation

from .config import COLUMNS


def clean(table: str, raw: dict) -> dict:
    if set(raw) != set(COLUMNS[table]):
        raise ValueError("Unexpected fields")
    row = {}
    for key in COLUMNS[table]:
        value = " ".join(str(raw[key]).split()) if raw[key] is not None else ""
        if key == "delivered_on" and not value:
            row[key] = None
            continue
        if not value:
            raise ValueError(f"{key}: missing value")
        try:
            if key == "id" or key.endswith("_id") or key == "quantity":
                limit = 2**31 if key == "quantity" else 2**63
                number = int(value)
                if not 0 < number < limit:
                    raise ValueError
                row[key] = number
            elif key in {"price", "unit_price", "amount"}:
                money = Decimal(value)
                limit = 10**12 if key == "amount" else 10**10
                if not money.is_finite() or not 0 <= money < limit or money != money.quantize(Decimal(".01")):
                    raise ValueError
                row[key] = money
            elif key.endswith("_on"):
                row[key] = date.fromisoformat(value)
            elif key == "email":
                row[key] = value.lower()
            else:
                row[key] = value.title()
        except (ValueError, InvalidOperation) as exc:
            raise ValueError(f"{key}: invalid value") from exc
    if row.get("method") == "Upi":
        row["method"] = "UPI"
    return row
