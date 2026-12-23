"""Gunicorn production configuration for Clear Air Window Flask Backend."""

import multiprocessing
import os

bind = f"{os.getenv('GUNICORN_HOST', '0.0.0.0')}:{os.getenv('PORT', os.getenv('FLASK_PORT', '8000'))}"
workers = int(os.getenv("GUNICORN_WORKERS", max(2, multiprocessing.cpu_count() * 2 + 1)))
threads = int(os.getenv("GUNICORN_THREADS", 2))
worker_class = "gthread"
timeout = int(os.getenv("GUNICORN_TIMEOUT", 120))
graceful_timeout = 30
keepalive = 5
accesslog = "-"
errorlog = "-"
loglevel = os.getenv("LOG_LEVEL", "info").lower()
proc_name = "clear_air_window_backend"
