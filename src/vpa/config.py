"""Application defaults and service limits."""

GEMINI_MODEL = "gemini-3.5-flash-lite"
STT_MODEL = "saaras:v4"
TTS_MODEL = "bulbul:v4-flash"

COMPANY_NAME = "Sunrise Bank"
DEFAULT_VOICE = "simran_enhi_customer"
VOICES = {
    "Simran": DEFAULT_VOICE,
    "Ishita": "ishita_enhi_customer",
    "Shubh": "shubh_enhi_banking",
}

# Sarvam REST limits; use WAV so multiple TTS responses can be joined safely.
TTS_MAX_CHARS = 2500
TTS_SAMPLE_RATE = 22050
STT_MAX_SECONDS = 30
API_TIMEOUT_SECONDS = 30
RETRY_DELAY_SECONDS = 1

# Keep inline PDF requests small enough to be practical on each turn.
PDF_MAX_BYTES = 10 * 1024 * 1024
PDF_WARN_PAGES = 30
PDF_MAX_PAGES = 1000

LANGUAGE_CODES = {
    "english": "en-IN",
    "hindi": "hi-IN",
    "hinglish": "hi-IN",
    "en": "en-IN",
    "hi": "hi-IN",
    "en-in": "en-IN",
    "hi-in": "hi-IN",
}
