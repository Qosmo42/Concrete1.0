"""Production entry point: the normal app, told to trust ONE reverse proxy in front of it.

Without ProxyFix every request would seem to come from the proxy's IP, so the per-IP chat
rate limit would be shared by all students, and Flask would think the site is plain http.
"""
from werkzeug.middleware.proxy_fix import ProxyFix

from backend import create_app

app = create_app()
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
