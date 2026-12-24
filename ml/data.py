"""Loading, validating and cleaning the Online Retail data.

The cleaning steps are deliberately explicit and every step records how many
rows it touched, so the "cleaning report" shown in the UI is real, not canned.
"""
from __future__ import annotations

import re
from pathlib import Path

import numpy as np
import pandas as pd

from . import config


class DatasetError(ValueError):
    """Raised when an uploaded dataset cannot be used."""


def load_raw(path: str | Path) -> pd.DataFrame:
    """Read an .xlsx/.xls/.csv file and normalise column names."""
    path = Path(path)
    suffix = path.suffix.lower()
    if suffix in (".xlsx", ".xlsm", ".xls"):
        sheets = pd.read_excel(path, sheet_name=None)  # Online Retail II has 2 sheets
        df = pd.concat(sheets.values(), ignore_index=True)
    elif suffix in (".csv", ".txt"):
        try:
            df = pd.read_csv(path, encoding="utf-8-sig")
        except UnicodeDecodeError:
            df = pd.read_csv(path, encoding="latin-1")
    else:
        raise DatasetError(f"Unsupported file type '{suffix}'. Use .xlsx or .csv")
    return normalise_columns(df)


def normalise_columns(df: pd.DataFrame) -> pd.DataFrame:
    compact_syn = {re.sub(r"[\s_-]+", "", k): v for k, v in config.COLUMN_SYNONYMS.items()}
    rename = {}
    for col in df.columns:
        raw_key = str(col).strip().lstrip("\ufeff").lower()
        compact_key = re.sub(r"[\s_-]+", "", raw_key)
        if raw_key in config.COLUMN_SYNONYMS:
            rename[col] = config.COLUMN_SYNONYMS[raw_key]
        elif compact_key in compact_syn:
            rename[col] = compact_syn[compact_key]
    df = df.rename(columns=rename)
    missing = [c for c in config.REQUIRED_COLUMNS if c not in df.columns]
    if missing:
        raise DatasetError(
            "Dataset is missing required column(s): " + ", ".join(missing)
            + ". Expected the UCI Online Retail schema "
            "(InvoiceNo, StockCode, Description, Quantity, InvoiceDate, UnitPrice, CustomerID, Country)."
        )
    for optional, default in (("Description", ""), ("Country", "Unknown"), ("CustomerID", np.nan)):
        if optional not in df.columns:
            df[optional] = default
    return df[["InvoiceNo", "StockCode", "Description", "Quantity",
               "InvoiceDate", "UnitPrice", "CustomerID", "Country"]].copy()


def _is_non_product(codes: pd.Series) -> pd.Series:
    up = codes.astype(str).str.strip().str.upper()
    mask = up.isin(config.NON_PRODUCT_CODES)
    for prefix in config.NON_PRODUCT_PREFIXES:
        mask |= up.str.startswith(prefix)
    return mask


def clean(raw: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, dict]:
    """Clean raw transactions.

    Returns (sales, returns, report):
      * sales   – valid merchandise sale lines (positive qty & price)
      * returns – genuine cancellations/returns (not matched to an in-data sale)
      * report  – dict describing every cleaning step with row counts
    """
    steps: list[dict] = []
    df = raw.copy()
    n0 = len(df)
    steps.append({"step": "Raw rows loaded", "rows": n0, "removed": 0})

    # --- types ---------------------------------------------------------
    df["InvoiceNo"] = df["InvoiceNo"].astype(str).str.strip()
    df["StockCode"] = df["StockCode"].astype(str).str.strip().str.upper()
    df["InvoiceDate"] = pd.to_datetime(df["InvoiceDate"], errors="coerce")
    df["Quantity"] = pd.to_numeric(df["Quantity"], errors="coerce")
    df["UnitPrice"] = pd.to_numeric(df["UnitPrice"], errors="coerce")
    raw_cust = df["CustomerID"]
    df["CustomerID"] = pd.to_numeric(raw_cust, errors="coerce")
    if df["CustomerID"].isna().all():
        str_cust = raw_cust.where(raw_cust.notna(), "").astype(str).str.strip()
        non_empty = str_cust != ""
        if non_empty.any():
            codes, _ = pd.factorize(str_cust[non_empty], sort=True)
            df.loc[non_empty, "CustomerID"] = codes + 1
    df["Country"] = df["Country"].astype(str).str.strip().replace({"nan": "Unknown", "": "Unknown"})
    df["Description"] = (df["Description"].astype("object").where(df["Description"].notna(), "")
                         .astype(str).str.strip().str.upper())

    bad = df[["InvoiceDate", "Quantity", "UnitPrice"]].isna().any(axis=1)
    if bad.any():
        df = df[~bad]
        steps.append({"step": "Dropped rows with unparseable date/quantity/price",
                      "rows": len(df), "removed": int(bad.sum())})

    # --- exact duplicates ----------------------------------------------
    before = len(df)
    df = df.drop_duplicates()
    steps.append({"step": "Removed exact duplicate lines", "rows": len(df), "removed": before - len(df)})

    # --- split cancellations --------------------------------------------
    is_cancel = df["InvoiceNo"].str.upper().str.startswith("C")
    cancels = df[is_cancel].copy()
    df = df[~is_cancel].copy()
    steps.append({"step": "Separated cancellation invoices (InvoiceNo starts with 'C')",
                  "rows": len(df), "removed": len(cancels)})

    # --- non-positive quantity / price on normal invoices ---------------
    before = len(df)
    df = df[(df["Quantity"] > 0) & (df["UnitPrice"] > 0)]
    steps.append({"step": "Removed non-positive quantity/price lines (stock adjustments, free items, bad-debt)",
                  "rows": len(df), "removed": before - len(df)})

    # --- non-merchandise codes ------------------------------------------
    before = len(df)
    df = df[~_is_non_product(df["StockCode"])]
    cancels = cancels[~_is_non_product(cancels["StockCode"])]
    steps.append({"step": "Removed non-merchandise codes (postage, fees, manual, samples, vouchers)",
                  "rows": len(df), "removed": before - len(df)})

    # --- fully reversed orders --------------------------------------------
    df, cancels, n_reversed = _remove_reversed_orders(df, cancels)
    steps.append({"step": "Removed orders fully reversed by a later cancellation (same customer, product, quantity)",
                  "rows": len(df), "removed": n_reversed})

    # --- description fill ----------------------------------------------------
    # Use the most frequent description per stock code so each product has one name.
    desc = (df[df["Description"] != ""].groupby("StockCode")["Description"]
            .agg(lambda s: s.value_counts().index[0]))
    df["Description"] = df["StockCode"].map(desc).fillna(df["Description"])
    df.loc[df["Description"] == "", "Description"] = df["StockCode"]
    cancels["Description"] = cancels["StockCode"].map(desc).fillna(cancels["Description"])

    df["Revenue"] = (df["Quantity"] * df["UnitPrice"]).round(2)
    cancels["Revenue"] = (cancels["Quantity"].abs() * cancels["UnitPrice"]).round(2)

    n_missing_cust = int(df["CustomerID"].isna().sum())
    steps.append({"step": "Rows without CustomerID kept for sales analysis (excluded from customer models)",
                  "rows": len(df), "removed": 0, "note": n_missing_cust})

    df = df.sort_values("InvoiceDate").reset_index(drop=True)
    cancels = cancels.sort_values("InvoiceDate").reset_index(drop=True)

    if df.empty:
        raise DatasetError("No valid sales rows remain after cleaning.")

    report = {
        "raw_rows": n0,
        "clean_rows": len(df),
        "return_rows": len(cancels),
        "rows_missing_customer": n_missing_cust,
        "date_min": str(df["InvoiceDate"].min().date()),
        "date_max": str(df["InvoiceDate"].max().date()),
        "steps": steps,
    }
    return df, cancels, report


def _remove_reversed_orders(sales: pd.DataFrame, cancels: pd.DataFrame):
    """Drop sale lines that are fully undone by a later cancellation line.

    A cancellation that exactly negates an earlier sale (same customer, same
    product, same quantity) is not a real "return" in the business sense and
    produces absurd one-day revenue spikes (e.g. an 80,995-unit order that was
    cancelled minutes later). Both lines are removed from sales/returns.
    """
    c = cancels[cancels["CustomerID"].notna()].copy()
    if c.empty:
        return sales, cancels, 0
    c["_q"] = c["Quantity"].abs()
    s = sales[sales["CustomerID"].notna()][["CustomerID", "StockCode", "Quantity", "InvoiceDate"]].copy()
    s["_sid"] = s.index
    s = s.rename(columns={"Quantity": "_q", "InvoiceDate": "_sdate"})
    s["InvoiceDate"] = s["_sdate"]
    c["_cid"] = c.index
    c = c.sort_values("InvoiceDate")
    s = s.sort_values("InvoiceDate")
    merged = pd.merge_asof(c, s[["CustomerID", "StockCode", "_q", "InvoiceDate", "_sid"]],
                           on="InvoiceDate", by=["CustomerID", "StockCode", "_q"],
                           direction="backward", suffixes=("", "_s"))
    merged = merged.dropna(subset=["_sid"])
    # one cancellation per sale line (earliest cancellation wins)
    merged = merged.sort_values("InvoiceDate").drop_duplicates("_sid", keep="first")
    sale_ids = merged["_sid"].astype(int).tolist()
    cancel_ids = merged["_cid"].tolist()
    sales = sales.drop(index=sale_ids)
    cancels = cancels.drop(index=cancel_ids)
    return sales, cancels, len(sale_ids)


def daily_series(sales: pd.DataFrame) -> pd.DataFrame:
    """Aggregate to one row per *trading* day (days with at least one sale)."""
    d = sales.assign(Date=sales["InvoiceDate"].dt.normalize())
    g = d.groupby("Date")
    out = pd.DataFrame({
        "revenue": g["Revenue"].sum(),
        "quantity": g["Quantity"].sum(),
        "orders": g["InvoiceNo"].nunique(),
        "customers": g["CustomerID"].nunique(),
        "lines": g.size(),
    })
    out["aov"] = out["revenue"] / out["orders"]
    out.index.name = "date"
    return out
