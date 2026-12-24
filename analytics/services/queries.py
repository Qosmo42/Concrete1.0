"""Database access layer: filtered aggregates returned as pandas objects.

All aggregates are cached (keyed by the active dataset version + filters) because the
underlying table holds ~500k rows.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from dataclasses import dataclass

import numpy as np
import pandas as pd
from django.core.cache import cache
from django.db.models import Count, F, Max, Min, Sum
from django.db.models.functions import Coalesce

from ..models import AnalysisArtifact, Dataset, Transaction

CACHE_SECONDS = 60 * 60


# ---------------------------------------------------------------------------
# Versioning / filters
# ---------------------------------------------------------------------------
def data_version() -> str:
    hit = cache.get("meta:data_version")
    if hit is not None:
        return hit
    ds = Dataset.objects.filter(is_active=True).only("id", "finished_at").first()
    val = f"{ds.id}-{int(ds.finished_at.timestamp()) if ds and ds.finished_at else 0}" if ds else "none"
    cache.set("meta:data_version", val, 30)
    return val


def has_data() -> bool:
    hit = cache.get("meta:has_data")
    if hit is not None:
        return hit
    val = Dataset.objects.filter(is_active=True).exists() and Transaction.objects.exists()
    cache.set("meta:has_data", val, 30)
    return val


def cached(key_parts, fn):
    raw = json.dumps([data_version(), *key_parts], default=str, sort_keys=True)
    key = "q:" + hashlib.md5(raw.encode()).hexdigest()
    hit = cache.get(key)
    if hit is not None:
        return hit
    val = fn()
    cache.set(key, val, CACHE_SECONDS)
    return val


@dataclass(frozen=True)
class Filters:
    start: dt.date | None = None
    end: dt.date | None = None
    country: str | None = None

    def key(self):
        return [str(self.start), str(self.end), self.country]


def _parse_date(v):
    try:
        return dt.date.fromisoformat(v) if v else None
    except (ValueError, TypeError):
        return None


def parse_filters(params) -> Filters:
    country = (params.get("country") or "").strip() or None
    if country and country.lower() == "all":
        country = None
    return Filters(_parse_date(params.get("start")), _parse_date(params.get("end")), country)


def bounds() -> tuple[dt.date | None, dt.date | None]:
    def _f():
        a = Transaction.objects.aggregate(a=Min("date"), b=Max("date"))
        return a["a"], a["b"]
    return cached(["bounds"], _f)


def countries() -> list[str]:
    return cached(["countries"], lambda: list(
        Transaction.objects.values("country").annotate(r=Sum("revenue")).order_by("-r").values_list("country", flat=True)))


def tx(f: Filters, with_country=True):
    q = Transaction.objects.all()
    if f.start:
        q = q.filter(date__gte=f.start)
    if f.end:
        q = q.filter(date__lte=f.end)
    if f.country and with_country:
        q = q.filter(country=f.country)
    return q


def artifact(key, default=None):
    row = cached(["artifact", key], lambda: AnalysisArtifact.objects.filter(key=key).values_list("data", flat=True).first())
    return default if row is None else row


# ---------------------------------------------------------------------------
# Aggregates
# ---------------------------------------------------------------------------
def daily(f: Filters) -> pd.DataFrame:
    def _f():
        rows = tx(f).values("date").annotate(
            revenue=Sum("revenue"), quantity=Sum("quantity"), orders=Count("invoice_no", distinct=True),
            customers=Count("customer_id", distinct=True), lines=Count("id")).order_by("date")
        df = pd.DataFrame(list(rows))
        if df.empty:
            return pd.DataFrame(columns=["revenue", "quantity", "orders", "customers", "lines", "aov"])
        df["date"] = pd.to_datetime(df["date"])
        df = df.set_index("date")
        df["aov"] = df["revenue"] / df["orders"]
        return df
    return cached(["daily", *f.key()], _f)


def resampled(f: Filters, freq: str) -> pd.DataFrame:
    """freq: 'D', 'MS' (month) or 'YS' (year)."""
    d = daily(f)
    if d.empty or freq == "D":
        return d
    r = d[["revenue", "quantity", "orders", "lines"]].resample(freq).sum()
    r = r[r["revenue"] > 0]
    r["aov"] = r["revenue"] / r["orders"]
    return r


def kpis(f: Filters) -> dict:
    def _agg(ff):
        a = tx(ff).aggregate(revenue=Sum("revenue"), quantity=Sum("quantity"), orders=Count("invoice_no", distinct=True),
                             customers=Count("customer_id", distinct=True), products=Count("stock_code", distinct=True))
        a = {k: (v or 0) for k, v in a.items()}
        a["aov"] = a["revenue"] / a["orders"] if a["orders"] else 0
        return a

    def _f():
        cur = _agg(f)
        out = {"current": cur, "previous": None, "deltas": {}}
        lo, hi = bounds()
        s, e = f.start or lo, f.end or hi
        if (f.start or f.end) and s and e:
            span = (e - s).days + 1
            ps, pe = s - dt.timedelta(days=span), s - dt.timedelta(days=1)
            if lo and pe >= lo:
                prev = _agg(Filters(ps, pe, f.country))
                out["previous"] = prev
                out["deltas"] = {k: ((cur[k] / prev[k] - 1) * 100 if prev[k] else None) for k in cur}
                out["previous_range"] = [str(ps), str(pe)]
        return out
    return cached(["kpis", *f.key()], _f)


def top_products(f: Filters, by="revenue", n=10) -> pd.DataFrame:
    def _f():
        rows = (tx(f).values("stock_code").annotate(description=Max("description"), revenue=Sum("revenue"),
                                                     quantity=Sum("quantity"), orders=Count("invoice_no", distinct=True))
                .order_by("-" + ("quantity" if by == "quantity" else "revenue"))[:n])
        return pd.DataFrame(list(rows))
    return cached(["top_products", by, n, *f.key()], _f)


def all_products(f: Filters) -> pd.DataFrame:
    def _f():
        rows = tx(f).values("stock_code").annotate(description=Max("description"), revenue=Sum("revenue"),
                                                    quantity=Sum("quantity"), orders=Count("invoice_no", distinct=True),
                                                    customers=Count("customer_id", distinct=True)).order_by("-revenue")
        return pd.DataFrame(list(rows))
    return cached(["all_products", *f.key()], _f)


def country_table(f: Filters) -> pd.DataFrame:
    def _f():
        rows = tx(f, with_country=False).values("country").annotate(
            revenue=Sum("revenue"), quantity=Sum("quantity"), orders=Count("invoice_no", distinct=True),
            customers=Count("customer_id", distinct=True)).order_by("-revenue")
        df = pd.DataFrame(list(rows))
        if not df.empty:
            df["share"] = df["revenue"] / df["revenue"].sum()
            df["aov"] = df["revenue"] / df["orders"]
        return df
    return cached(["country_table", f.start, f.end], _f)


def hour_dow(f: Filters) -> pd.DataFrame:
    def _f():
        return pd.DataFrame(list(tx(f).values("dow", "hour").annotate(revenue=Sum("revenue"), orders=Count("invoice_no", distinct=True))))
    return cached(["hour_dow", *f.key()], _f)


def invoice_values(f: Filters) -> pd.Series:
    def _f():
        rows = tx(f).values("invoice_no").annotate(v=Sum("revenue")).values_list("v", flat=True)
        return pd.Series(list(rows), dtype=float)
    return cached(["invoice_values", *f.key()], _f)


def product_series(code: str, f: Filters) -> pd.DataFrame:
    def _f():
        rows = tx(f).filter(stock_code=code).values("date").annotate(revenue=Sum("revenue"), quantity=Sum("quantity")).order_by("date")
        df = pd.DataFrame(list(rows))
        if not df.empty:
            df["date"] = pd.to_datetime(df["date"])
            df = df.set_index("date")
        return df
    return cached(["product_series", code, *f.key()], _f)


def full_daily_series() -> pd.DataFrame:
    """Unfiltered daily series with the columns the forecasting code expects."""
    return daily(Filters())


def correlation_frame(f: Filters) -> pd.DataFrame:
    d = daily(f)
    if len(d) < 5:
        return pd.DataFrame()
    c = d[["revenue", "quantity", "orders", "customers", "lines", "aov"]].copy()
    c["avg_unit_price"] = c["revenue"] / c["quantity"].replace(0, np.nan)
    c["items_per_order"] = c["quantity"] / c["orders"].replace(0, np.nan)
    c["day_of_week"] = d.index.dayofweek
    return c.corr(numeric_only=True)
