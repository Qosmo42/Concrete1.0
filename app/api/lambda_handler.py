"""AWS Lambda entry point for the HTTP API: ``app.api.lambda_handler.handler``.

Mangum wraps the FastAPI app for API Gateway HTTP API payload format v2.
``lifespan="off"`` because the app has no startup/shutdown hooks and Lambda
should not pay for lifespan handling on every cold start.
"""

from __future__ import annotations

from mangum import Mangum

from app.main import app

handler = Mangum(app, lifespan="off")

__all__ = ["handler"]
