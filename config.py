import os
from dotenv import load_dotenv

load_dotenv()

TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "qwen2.5:7b")

if not TELEGRAM_BOT_TOKEN:
	raise RuntimeError("Не найден TELEGRAM_BOT_TOKEN. Проверь файл .env")
