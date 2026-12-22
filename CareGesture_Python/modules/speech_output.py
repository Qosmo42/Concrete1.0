"""Optional offline text-to-speech announcement helper."""

from typing import Optional


def speak(text: str, enabled: bool = True, rate: int = 165) -> bool:
    """Speak text using pyttsx3 if available; fails gracefully without crashing."""
    if not enabled or not text.strip():
        return False
    try:
        import pyttsx3  # Optional dependency

        engine = pyttsx3.init()
        engine.setProperty("rate", rate)
        engine.say(text)
        engine.runAndWait()
        return True
    except Exception:
        return False
