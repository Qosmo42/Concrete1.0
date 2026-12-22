"""uvicorn target: `uvicorn app.web.asgi:app`."""
from ..config import Settings
from ..db import init_db, make_engine
from ..notify import Notifier
from .main import create_app

_settings = Settings.from_env()
_engine = make_engine(_settings.db_path)
init_db(_engine)
_settings.uploads_dir.mkdir(parents=True, exist_ok=True)
app = create_app(_settings, _engine, Notifier(_settings))
