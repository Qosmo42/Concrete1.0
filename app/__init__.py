"""Fog Mode backend package.

The pure risk engine lives in ``app.engine`` and has no FastAPI / AWS / I/O
dependencies. Fixture access lives in ``app.fixtures`` and only needs the
standard library (plus engine types for the typed station helper).
"""

__version__ = "0.1.0"
