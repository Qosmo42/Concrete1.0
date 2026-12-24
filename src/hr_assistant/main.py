"""Application entrypoint exporting the FastAPI app for Uvicorn."""

from hr_assistant.api import app, create_app

__all__ = ["app", "create_app"]
