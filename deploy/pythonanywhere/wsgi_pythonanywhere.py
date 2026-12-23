"""PythonAnywhere WSGI file for SVT AI.

Copy the content of this file into the WSGI file PythonAnywhere shows on the "Web" tab
(/var/www/<username>_pythonanywhere_com_wsgi.py) and change PROJECT to your folder.
All settings (SECRET_KEY, REALTIME_MODE=poll, REAL_IP_HEADER=X-Real-IP...) go in PROJECT/.env.
"""
import sys
from pathlib import Path

PROJECT = Path("/home/YOUR_USERNAME/svt-ai")        # <-- change this
if str(PROJECT) not in sys.path:
    sys.path.insert(0, str(PROJECT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(PROJECT / ".env")

from backend import create_app  # noqa: E402

application = create_app()
