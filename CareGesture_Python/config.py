"""Central configuration for the CareGesture Python/Streamlit prototype."""

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
MODELS_DIR = BASE_DIR / "models"
DATABASE_DIR = BASE_DIR / "database"

DATASET_PATH = DATA_DIR / "dataset.csv"
MODEL_PATH = MODELS_DIR / "trained_model.pkl"
DATABASE_PATH = DATABASE_DIR / "requests.db"

for folder in (DATA_DIR, MODELS_DIR, DATABASE_DIR):
    folder.mkdir(parents=True, exist_ok=True)

GESTURE_CLASSES = {
    "assistance": {
        "label": "Assistance",
        "message": "Patient needs general assistance",
        "hint": "Open palm raised upright",
    },
    "water": {
        "label": "Water",
        "message": "Patient would like a drink of water",
        "hint": "Thumb and pinky extended",
    },
    "food": {
        "label": "Food",
        "message": "Patient is requesting food",
        "hint": "Pinched fingertips facing upward",
    },
    "comfort": {
        "label": "Comfort",
        "message": "Patient needs comfort adjustment",
        "hint": "Index and middle finger raised (V sign)",
    },
    "discomfort": {
        "label": "Discomfort",
        "message": "Patient is experiencing physical discomfort",
        "hint": "Closed fist held steady",
    },
    "neutral": {
        "label": "Neutral",
        "message": "No active request",
        "hint": "Relaxed resting hand",
    },
}

DEFAULT_CONFIDENCE_THRESHOLD = 0.72
DEFAULT_STABILITY_FRAMES = 8
DEFAULT_COOLDOWN_SECONDS = 8
DEFAULT_MIN_BRIGHTNESS = 55
