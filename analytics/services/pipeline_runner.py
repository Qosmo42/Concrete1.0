"""Runs the ML pipeline and persists its results into SQLite."""
from __future__ import annotations

import logging
import threading
import traceback
from pathlib import Path

import pandas as pd
from django.conf import settings
from django.core.cache import cache
from django.db import connection, transaction
from django.utils import timezone

from ml import pipeline
from ml.metrics import clean_json

from ..models import (AnalysisArtifact, CustomerProfile, DailyAnomaly, Dataset, InvoiceAnomaly, ProductStat,
                      Transaction)

log = logging.getLogger(__name__)
_lock = threading.Lock()


def _nn(v):
    return None if v is None or (isinstance(v, float) and pd.isna(v)) else v


def persist(out: pipeline.PipelineOutput, dataset: Dataset) -> None:
    """Replace all analytics tables with the results of ``out`` (atomic)."""
    s = out.sales
    rows = zip(
        s["InvoiceNo"].str.slice(0, 20), s["StockCode"].str.slice(0, 30), s["Description"].str.slice(0, 300), s["Quantity"].astype(int),
        s["UnitPrice"].astype(float), s["Revenue"].astype(float),
        s["InvoiceDate"].dt.strftime("%Y-%m-%d %H:%M:%S"), s["InvoiceDate"].dt.strftime("%Y-%m-%d"),
        s["InvoiceDate"].dt.hour.astype(int), s["InvoiceDate"].dt.dayofweek.astype(int),
        [None if pd.isna(c) else int(c) for c in s["CustomerID"]], s["Country"].str.slice(0, 60))
    with transaction.atomic():
        for m in (Transaction, CustomerProfile, DailyAnomaly, InvoiceAnomaly, ProductStat, AnalysisArtifact):
            m.objects.all().delete()
        with connection.cursor() as cur:
            cur.executemany(
                "INSERT INTO analytics_transaction (invoice_no, stock_code, description, quantity, unit_price, revenue,"
                " invoice_datetime, date, hour, dow, customer_id, country) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)"
                if connection.vendor == "sqlite" else
                "INSERT INTO analytics_transaction (invoice_no, stock_code, description, quantity, unit_price, revenue,"
                " invoice_datetime, date, hour, dow, customer_id, country) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                rows)

        if out.rfm is not None:
            CustomerProfile.objects.bulk_create([
                CustomerProfile(
                    customer_id=int(i), country=r.country[:60], recency=int(r.recency), frequency=int(r.frequency),
                    monetary=float(r.monetary), aov=float(r.aov), n_products=int(r.n_products),
                    first_purchase=r.first_purchase.date(), last_purchase=r.last_purchase.date(),
                    r_score=int(r.R), f_score=int(r.F), m_score=int(r.M), rfm_segment=r.rfm_segment,
                    cluster=int(r.cluster), cluster_label=r.cluster_label, pc1=float(r.pc1), pc2=float(r.pc2),
                    predicted_90d_spend=_nn(getattr(r, "predicted_90d_spend", None)))
                for i, r in out.rfm.iterrows()], batch_size=500)

        d = out.daily_anoms
        DailyAnomaly.objects.bulk_create([
            DailyAnomaly(date=i.date(), revenue=float(r.revenue), expected=float(r.expected), robust_z=float(r.robust_z),
                         iso_score=float(r.iso_score), z_flag=bool(r.z_flag), iso_flag=bool(r.iso_flag),
                         is_anomaly=bool(r.is_anomaly), direction=r.direction, reason=r.reason,
                         orders=int(r.orders), customers=int(r.customers))
            for i, r in d.iterrows()], batch_size=500)
        InvoiceAnomaly.objects.bulk_create([
            InvoiceAnomaly(invoice_no=r.InvoiceNo, date=r.date.to_pydatetime(),
                           customer_id=None if pd.isna(r.customer) else int(r.customer), country=r.country,
                           revenue=float(r.revenue), quantity=int(r.quantity), lines=int(r.lines),
                           mean_price=float(r.mean_price), score=float(r.score), x_median=float(r.x_median_invoice),
                           reason=r.reason[:300]) for r in out.invoice_anoms.itertuples()], batch_size=200)
        p = out.product_table
        ProductStat.objects.bulk_create([
            ProductStat(stock_code=str(i), description=str(r.description)[:300], revenue=float(r.revenue),
                        quantity=int(r.quantity), orders=int(r.orders), customers=int(r.customers),
                        avg_price=float(r.avg_price), abc_class=r.abc_class, rev_last_90d=float(r.rev_last_90d),
                        rev_prev_90d=float(r.rev_prev_90d), growth_pct=_nn(float(r.growth_pct)))
            for i, r in p.iterrows()], batch_size=500)

        arts = {
            "cleaning": out.report, "returns": out.returns_summary, "basket": out.basket,
            "forecast": out.forecast, "forecast_error": out.forecast_error,
            "segments": out.segments, "spend": out.spend, "spend_error": out.spend_error,
            "meta": {"seconds": out.seconds, "trained_at": timezone.now().isoformat(timespec="seconds")},
        }
        for k, v in arts.items():
            if v is not None:
                AnalysisArtifact.objects.create(key=k, data=clean_json(v))
        Dataset.objects.exclude(pk=dataset.pk).filter(is_active=True).update(is_active=False, status="superseded")
        dataset.is_active, dataset.status = True, "success"
        dataset.rows_raw, dataset.rows_clean = out.report["raw_rows"], out.report["clean_rows"]
        dataset.date_min, dataset.date_max = out.report["date_min"], out.report["date_max"]
        dataset.finished_at = timezone.now()
        dataset.stage = "Done"
        dataset.save()
    cache.clear()


def run_dataset(dataset_id: int, path: str | None = None, model_dir: Path | None = None) -> None:
    """Process the dataset file; updates the Dataset row as it goes. Safe to call in a thread."""
    ds = Dataset.objects.get(pk=dataset_id)
    path = path or ds.stored_path

    def progress(msg: str):
        ds.stage = msg[:200]
        ds.log += f"{timezone.now():%H:%M:%S}  {msg}\n"
        ds.save(update_fields=["stage", "log"])

    try:
        with _lock:                       # one pipeline at a time
            ds.status = "running"
            ds.save(update_fields=["status"])
            out = pipeline.run(path, model_dir=model_dir or settings.MODEL_DIR, progress=progress)
            progress("Saving results to the database")
            persist(out, ds)
            ds.log += "Finished OK\n"
            ds.save(update_fields=["log"])
            from . import models_cache
            models_cache.clear()
    except Exception as exc:
        log.error("Pipeline failed: %s", traceback.format_exc())
        ds.status, ds.error = "failed", f"{exc.__class__.__name__}: {exc}"[:1000]
        ds.stage = "Failed"
        ds.save()
    finally:
        connection.close()


def run_async(dataset_id: int) -> threading.Thread:
    t = threading.Thread(target=run_dataset, args=(dataset_id,), daemon=True, name=f"pipeline-{dataset_id}")
    t.start()
    return t
