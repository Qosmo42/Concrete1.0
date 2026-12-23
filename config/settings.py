
import os
from pathlib import Path
from dotenv import load_dotenv

# مسیر اصلی پروژه
BASE_DIR = Path(__file__).resolve().parent.parent

# بارگذاری فایل .env
load_dotenv(BASE_DIR / ".env")

# تنظیمات Ollama
OLLAMA_URL = os.getenv(
    "OLLAMA_URL",
    "http://localhost:11434"
)

MODEL_NAME = os.getenv(
    "MODEL_NAME",
    "qwen2.5:3b"
)

# مسیر پایگاه داده
DATABASE_PATH = BASE_DIR / os.getenv(
    "DATABASE_PATH",
    "data/retail.db"
)
