"""
Central config for the voice assistant.
Edit these values to match your setup.
"""
import os

# ---- Paths ----
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(os.path.expanduser("~"), "Assistant", "Outputs")
TRASH_DIR = os.path.join(os.path.expanduser("~"), "Assistant", "Trash")
LOG_DIR = os.path.join(BASE_DIR, "logs")
PREFERENCES_FILE = os.path.join(BASE_DIR, "preferences.json")

os.makedirs(OUTPUT_DIR, exist_ok=True)
os.makedirs(TRASH_DIR, exist_ok=True)
os.makedirs(LOG_DIR, exist_ok=True)

# ---- Wake word ----
WAKE_WORD_MODEL = "hey_jarvis"   # openWakeWord built-in model name
WAKE_WORD_THRESHOLD = 0.5

# ---- Whisper (STT) ----
WHISPER_MODEL_SIZE = "small"     # tiny/base/small/medium
WHISPER_DEVICE = "cpu"
WHISPER_COMPUTE_TYPE = "int8"

# ---- Ollama (planner / summarizer) ----
OLLAMA_MODEL = "qwen2.5:7b-instruct-q4_K_M"
OLLAMA_HOST = "http://localhost:11434"
OLLAMA_KEEP_ALIVE = "5m"

# ---- Piper (TTS) ----
PIPER_MODEL_PATH = os.path.join(BASE_DIR, "piper_models", "en_US-lessac-medium.onnx")

# ---- Browser automation ----
CHROME_PROFILE_DIR = os.path.join(os.path.expanduser("~"), "AssistantChromeProfile")
DEFAULT_AI_PROVIDER = "claude"   # claude | chatgpt | gemini -- overridable per command
AI_PROVIDER_URLS = {
    "claude": "https://claude.ai/new",
    "chatgpt": "https://chatgpt.com/",
    "gemini": "https://gemini.google.com/app",
}

# ---- Session context ----
MAX_CONTEXT_HISTORY = 8

# ---- Verification ----
MAX_RETRIES = 1

# ---- Listening / UI ----
WHISPER_LANGUAGE = None      # None = auto-detect; set "en" to force English (more accurate for short commands)
BEEP_ON_WAKE = True          # short beep when the wake word is heard, so you know when to speak

# ---- Agent (the LLM decides everything) ----
ASSISTANT_NAME = "Jarvis"
OLLAMA_NUM_CTX = 8192
OLLAMA_TEMPERATURE = 0.3
MAX_AGENT_STEPS = 8          # max tool-use rounds per request
HISTORY_MESSAGES = 12        # recent chat turns the model sees
DEFAULT_CITY = ""            # used for weather when you don't name a city, e.g. "Mysuru"
FOLLOW_UP_SECONDS = 8        # keep listening after a reply, no wake word needed (0 = off)
MAX_SPOKEN_CHARS = 420       # longer answers are shown on screen; only the start is read aloud

# ---- Personal memory + logs (kept OUTSIDE the project folder so updates never wipe them) ----
DATA_DIR = os.path.join(os.path.expanduser("~"), "Assistant")
MEMORY_FILE = os.path.join(DATA_DIR, "memory.json")
ACTIVITY_LOG = os.path.join(DATA_DIR, "activity_log.jsonl")
os.makedirs(DATA_DIR, exist_ok=True)

# ---- Reliability / WhatsApp ----
DEBUG_LOG = os.path.join(DATA_DIR, "debug.log")      # every decision + tool result, for troubleshooting
DEFAULT_COUNTRY_CODE = "91"                          # added to 10-digit phone numbers
WHATSAPP_LOAD_SECONDS = 15                           # how long to wait for WhatsApp Web before pressing Enter
