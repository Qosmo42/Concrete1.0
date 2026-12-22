"""Оповещения мониторинга в Telegram: подменный бот вместо настоящего."""
import json

from app.bot.telegram import TelegramError
from mlops.monitor import last_status, notify


class FakeBot:
    def __init__(self, fail=False):
        self.sent, self.fail = [], fail

    def send(self, chat_id, text, markup=None):
        if self.fail:
            raise TelegramError("sendMessage: сеть недоступна")
        self.sent.append((chat_id, text))


def report(status):
    checks = [{"metric": "error_rate", "title": "сбои модели", "value": 1.0 if status == "alert" else 0.0,
               "limit": 0.05, "status": status}]
    return {"status": status, "window": "27 запросов",
            "summary": {"n": 27, "releases": [3]}, "checks": checks}


def test_alert_after_ok_is_sent():
    bot = FakeBot()
    text = notify(report("alert"), "ok", api=bot, chat_id=42)
    assert bot.sent == [(42, text)]
    assert "ТРЕВОГА" in text and "сбои модели" in text and "порог 0.05" in text


def test_repeated_alert_is_not_sent():
    bot = FakeBot()
    assert notify(report("alert"), "alert", api=bot, chat_id=42) is None
    assert bot.sent == []


def test_recovery_is_sent():
    bot = FakeBot()
    text = notify(report("ok"), "alert", api=bot, chat_id=42)
    assert "восстановлена" in text and len(bot.sent) == 1


def test_ok_after_ok_is_silent():
    bot = FakeBot()
    assert notify(report("ok"), "ok", api=bot, chat_id=42) is None
    assert bot.sent == []


def test_telegram_failure_does_not_break_monitoring():
    assert notify(report("alert"), "ok", api=FakeBot(fail=True), chat_id=42) is None


def test_last_status_from_history(tmp_path):
    assert last_status(tmp_path) is None
    (tmp_path / "history.jsonl").write_text(
        json.dumps({"status": "ok"}) + "\n" + json.dumps({"status": "alert"}) + "\n", encoding="utf-8")
    assert last_status(tmp_path) == "alert"
