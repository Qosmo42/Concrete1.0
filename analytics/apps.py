import sys
import threading

from django.apps import AppConfig


def _configure_sqlite(sender, connection, **kwargs):
    if connection.vendor == "sqlite":
        with connection.cursor() as cur:
            cur.execute("PRAGMA journal_mode=WAL;")
            cur.execute("PRAGMA synchronous=NORMAL;")
            cur.execute("PRAGMA temp_store=MEMORY;")
            cur.execute("PRAGMA cache_size=-32000;")


def _warmup():
    try:
        from django.db import close_old_connections
        from .services import gemini, insights, models_cache, queries as Q, realtime
        close_old_connections()
        if Q.has_data():
            Q.kpis(Q.Filters())
            insights.context_brief(Q.Filters())
            realtime._get_inv_scorer()
            fc = Q.artifact("forecast") or {}
            best = fc.get("best_model")
            if best:
                models_cache.forecaster(best)
        if gemini.is_configured():
            gemini._client()
    except Exception:
        pass


class AnalyticsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "analytics"
    verbose_name = "AI Predictive Analytics"

    def ready(self):
        from django.db.backends.signals import connection_created
        from django.db.models.signals import post_migrate

        from .db_indexes import ensure_indexes
        connection_created.connect(_configure_sqlite)
        post_migrate.connect(ensure_indexes, sender=self)
        if "runserver" in sys.argv:
            threading.Thread(target=_warmup, daemon=True, name="nova-warmup").start()
