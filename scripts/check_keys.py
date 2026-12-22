"""Verify credentials with minimal live requests, without logging secrets."""

import argparse
import base64
import io
import os
import sys

from dotenv import load_dotenv
from google import genai
from google.genai import types
from sarvamai import SarvamAI

from vpa.config import DEFAULT_VOICE, GEMINI_MODEL, STT_MODEL, TTS_MODEL


def report(label, function):
    try:
        result = function()
        print(f"PASS: {label}", flush=True)
        return True, result
    except Exception as exc:
        # Exception bodies can contain credentials or private request data.
        status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
        status_text = f", HTTP {status}" if isinstance(status, int) else ""
        print(f"FAIL: {label} ({type(exc).__name__}{status_text})", flush=True)
        return False, None


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check-google-search",
        action="store_true",
        help="Optional diagnostic for the deferred Gemini Search grounding integration.",
    )
    args = parser.parse_args()
    load_dotenv()
    sarvam_key = os.getenv("SARVAM_API_KEY")
    gemini_key = os.getenv("GEMINI_API_KEY")
    print("SARVAM_API_KEY:", "set" if sarvam_key else "missing")
    print("GEMINI_API_KEY:", "set" if gemini_key else "missing")
    if not sarvam_key or not gemini_key:
        return 1

    sarvam = SarvamAI(api_subscription_key=sarvam_key, timeout=30)
    gemini = genai.Client(api_key=gemini_key, http_options=types.HttpOptions(timeout=30000))

    def tts():
        response = sarvam.text_to_speech.convert(
            text="Hello, welcome to Sunrise Bank.",
            language_code="en-IN", model=TTS_MODEL,
            speaker=DEFAULT_VOICE, output_audio_codec="wav",
        )
        audio = base64.b64decode(response.audios[0])
        if not audio.startswith(b"RIFF"):
            raise ValueError("Expected WAV audio")
        return audio

    def stt():
        if audio is None:
            raise ValueError("TTS check did not produce audio")
        file = io.BytesIO(audio)
        file.name = "check.wav"
        response = sarvam.speech_to_text.transcribe(
            file=file, model=STT_MODEL, mode="transcribe", language_code="unknown"
        )
        if not response.transcript.strip():
            raise ValueError("Empty transcript")

    def generate():
        response = gemini.models.generate_content(
            model=GEMINI_MODEL, contents="Reply with just the word OK."
        )
        if not response.text or not response.text.strip():
            raise ValueError("Empty response")

    def search():
        response = gemini.models.generate_content(
            model=GEMINI_MODEL,
            contents="Use Google Search to find today's latest NASA press release. Give its title.",
            config=types.GenerateContentConfig(
                tools=[types.Tool(google_search=types.GoogleSearch())]
            ),
        )
        metadata = response.candidates[0].grounding_metadata
        if not metadata or not any(c.web and c.web.uri for c in metadata.grounding_chunks or []):
            raise ValueError("No grounded sources returned")

    tts_ok, audio = report("Sarvam TTS", tts)
    stt_ok, _ = report("Sarvam STT (round trip)", stt)
    text_ok, _ = report(f"Gemini text ({GEMINI_MODEL})", generate)
    search_ok = True
    if args.check_google_search:
        search_ok, _ = report("Gemini Google Search grounding", search)
    else:
        print("SKIP: Google Search grounding (not part of the current app)", flush=True)
    return 0 if all((tts_ok, stt_ok, text_ok, search_ok)) else 1


if __name__ == "__main__":
    sys.exit(main())
