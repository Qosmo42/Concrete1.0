# AI Link Saver: заметки для нового чата

Цель: Telegram-бот, который принимает ссылку, достаёт текст, делает саммари, 5 мыслей и категорию через AI, сохраняет в SQLite.
Я новичок, нужен режим обучения: маленькие шаги, объяснения терминов, задание после каждого этапа, ждать моего ответа перед следующим шагом.

Стек: Python 3.14, aiogram 3, SQLAlchemy + aiosqlite, trafilatura, python-dotenv, pytest.
AI: Ollama (qwen2.5:7b) локально, т.к. Claude API недоступен. AI-код изолирован в `bot/services/ai_service.py`.
Система: Windows, VS Code, PowerShell, `.venv`, RTX 3060 12 ГБ.

Структура: `main.py`, `config.py`, `bot/handlers/{start,links}.py`, `bot/utils/url_validator.py` (защита от SSRF).

Сделано: этап 1-3 (окружение, /start, проверка URL, загрузка страницы
через httpx + trafilatura, защита от SSRF в т.ч. при редиректах).
Википедия отдаёт 403 (скорее всего из-за VPN), это нормально.
Следующее: этап 4, bot/services/ai_service.py (Ollama, JSON-ответ),
затем этап 5 (SQLite).

Правила: токены только в `.env`, ничего секретного в чат не слать.
