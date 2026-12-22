from pathlib import Path

import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision

MODEL = Path(__file__).resolve().parent.parent / "models" / "face_landmarker.task"


def landmarker():
    options = vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(MODEL)),
        running_mode=vision.RunningMode.IMAGE,
        num_faces=1,
    )
    return vision.FaceLandmarker.create_from_options(options)


def detect(detector, path):
    image = mp.Image.create_from_file(path)
    result = detector.detect(image)
    if not result.face_landmarks:
        return None
    points = result.face_landmarks[0]
    return np.array([[p.x * image.width, p.y * image.height] for p in points])