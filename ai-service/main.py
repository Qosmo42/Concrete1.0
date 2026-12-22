import base64
import io
import json
import logging
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated
from urllib.parse import urlsplit

import httpx
import matplotlib
matplotlib.use("Agg")
from matplotlib import colormaps
import numpy as np
import tensorflow as tf
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field, HttpUrl
from PIL import Image
from starlette.concurrency import run_in_threadpool
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def configured_path(name: str, default: str) -> Path:
    path = Path(os.getenv(name, default)).expanduser()
    return path if path.is_absolute() else BASE_DIR / path


MODEL_PATH = configured_path("MODEL_PATH", "models/final_brain_tumor_model.keras")
MODEL_PROFILE = "resnet50" if "resnet" in MODEL_PATH.stem.casefold() else "densenet121"
CLASS_NAMES_PATH = configured_path(
    "CLASS_NAMES_PATH",
    "config/resnet50_class_names.json" if MODEL_PROFILE == "resnet50" else "config/class_names.json",
)
MODEL_DISPLAY_NAME = "ResNet50" if MODEL_PROFILE == "resnet50" else "DenseNet121 Fine-Tuned"
DEFAULT_PREPROCESSING_CONFIG = (
    "config/resnet50_preprocessing_config.json"
    if MODEL_PROFILE == "resnet50"
    else "config/preprocessing_config.json"
)
PREPROCESSING_PATH = configured_path("PREPROCESSING_PATH", DEFAULT_PREPROCESSING_CONFIG)
GRADCAM_PATH = configured_path(
    "GRADCAM_CONFIG_PATH",
    "gradcam/resnet50_gradcam_config.json" if MODEL_PROFILE == "resnet50" else "gradcam/gradcam_config.json",
)
GRADCAM_EXPLICITLY_CONFIGURED = bool(os.getenv("GRADCAM_CONFIG_PATH"))
MAX_IMAGE_BYTES = 50 * 1024 * 1024
REQUEST_TIMEOUT = float(os.getenv("IMAGE_FETCH_TIMEOUT_SECONDS", "20"))
SERVICE_API_KEY = os.getenv("AI_SERVICE_API_KEY", "")
logger = logging.getLogger("uvicorn.error")


class AnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    scanId: str = Field(min_length=1, max_length=40)
    imageUrl: HttpUrl
    format: str = Field(min_length=1, max_length=12)


@asynccontextmanager
async def lifespan(app: FastAPI):
    required_paths = [MODEL_PATH, CLASS_NAMES_PATH, PREPROCESSING_PATH]
    if MODEL_PROFILE != "resnet50" or GRADCAM_EXPLICITLY_CONFIGURED or GRADCAM_PATH.is_file():
        required_paths.append(GRADCAM_PATH)
    for path in required_paths:
        if not path.is_file():
            raise RuntimeError(f"Required AI artifact not found: {path}")

    with CLASS_NAMES_PATH.open(encoding="utf-8") as file:
        classes_config = json.load(file)
    with PREPROCESSING_PATH.open(encoding="utf-8") as file:
        preprocessing_config = json.load(file)
    gradcam_config = None
    if MODEL_PROFILE != "resnet50" or GRADCAM_EXPLICITLY_CONFIGURED or GRADCAM_PATH.is_file():
        with GRADCAM_PATH.open(encoding="utf-8") as file:
            gradcam_config = json.load(file)
        if MODEL_PROFILE == "resnet50":
            gradcam_config = {
                **gradcam_config,
                "backbone": gradcam_config.get("nested_backbone_layer"),
                "target_layer": gradcam_config.get("last_conv_layer"),
                "display_heatmap_size": gradcam_config.get("upsample", {}).get("size"),
                "overlay_alpha": gradcam_config.get("overlay", {}).get("alpha", 0.4),
                "positive_activations_only": gradcam_config.get("relu_on_cam", True),
            }
        if MODEL_PROFILE == "resnet50" and "resnet" not in str(gradcam_config.get("backbone", "")).casefold():
            resnet_gradcam_path = BASE_DIR / "gradcam/resnet50_gradcam_config.json"
            if GRADCAM_PATH != resnet_gradcam_path and resnet_gradcam_path.is_file():
                with resnet_gradcam_path.open(encoding="utf-8") as file:
                    source_config = json.load(file)
                gradcam_config = {
                    **source_config,
                    "backbone": source_config.get("nested_backbone_layer"),
                    "target_layer": source_config.get("last_conv_layer"),
                    "display_heatmap_size": source_config.get("upsample", {}).get("size"),
                    "overlay_alpha": source_config.get("overlay", {}).get("alpha", 0.4),
                    "positive_activations_only": source_config.get("relu_on_cam", True),
                }
            if "resnet" not in str(gradcam_config.get("backbone", "")).casefold():
                logger.warning("No compatible ResNet50 Grad-CAM config found; Grad-CAM is disabled")
                gradcam_config = None

    class_names = classes_config.get("class_names")
    expected_classes = classes_config.get("num_classes")
    if not isinstance(class_names, list) or not class_names or len(class_names) != expected_classes:
        raise RuntimeError("class_names.json has an invalid class list or count")
    preprocessing_input = preprocessing_config.get("input", preprocessing_config)
    configured_model_shape = preprocessing_input.get("model_input_shape", [224, 224, 3])
    if len(configured_model_shape) == 4:
        configured_model_shape = configured_model_shape[1:]
    if configured_model_shape != [224, 224, 3]:
        raise RuntimeError("This service currently expects a 224x224 RGB model input configuration")

    model = tf.keras.models.load_model(MODEL_PATH, compile=False)
    if tuple(model.input_shape[1:]) != tuple(configured_model_shape):
        raise RuntimeError(f"Model input shape {model.input_shape} does not match preprocessing config")
    if int(model.output_shape[-1]) != len(class_names):
        raise RuntimeError("Model output class count does not match class_names.json")

    backbone = None
    model_top_layers = []
    if gradcam_config:
        backbone_name = gradcam_config.get("backbone", "densenet121")
        target_layer_name = gradcam_config.get("target_layer")
        try:
            try:
                backbone = model.get_layer(backbone_name)
            except ValueError:
                matching_backbone = next(
                    (layer for layer in model.layers if layer.name.casefold() == backbone_name.casefold()),
                    None,
                )
                if matching_backbone is None:
                    raise
                backbone = matching_backbone
            target_layer = backbone.get_layer(target_layer_name)
        except (ValueError, AttributeError) as error:
            raise RuntimeError("Grad-CAM backbone or target layer does not exist in the selected model") from error
        if tuple(target_layer.output.shape[1:]) != tuple(gradcam_config.get("feature_map_shape", [])):
            raise RuntimeError("Grad-CAM feature map shape does not match the configured target layer")
        model_top_layers = model.layers[model.layers.index(backbone) + 1:]
    elif MODEL_PROFILE == "resnet50":
        logger.warning("ResNet50 selected without a ResNet-specific Grad-CAM config; Grad-CAM is disabled")

    app.state.model = model
    app.state.model_name = MODEL_DISPLAY_NAME
    app.state.model_version = MODEL_PATH.stem
    app.state.class_names = class_names
    app.state.preprocessing = preprocessing_config
    app.state.gradcam = gradcam_config
    app.state.backbone = backbone
    app.state.model_top_layers = model_top_layers
    yield
    app.state.model = None


app = FastAPI(title="BrainScan model inference", version="1.0.0", lifespan=lifespan)


@app.get("/health")
async def health():
    loaded = getattr(app.state, "model", None) is not None
    return {
        "status": "ok" if loaded else "loading",
        "model": getattr(app.state, "model_name", MODEL_DISPLAY_NAME),
        "loaded": loaded,
        "gradCamEnabled": bool(getattr(app.state, "gradcam", None)),
    }


def preprocess_image(image_bytes: bytes, config: dict) -> tuple[np.ndarray, Image.Image]:
    input_config = config.get("input", config)
    normalization = config.get("normalization", {})
    resize_config = config.get("resize", {})
    image_size = input_config.get("image_size", config.get("image_size"))
    if not image_size:
        raise ValueError("Preprocessing config is missing image_size")
    channels = int(input_config.get("channels", 3))
    decoded = tf.io.decode_image(image_bytes, channels=channels, expand_animations=False)
    resized = tf.image.resize(
        decoded,
        image_size,
        method=resize_config.get("method", "bilinear"),
        antialias=bool(resize_config.get("antialias", False)),
    )
    pixels = np.asarray(tf.cast(resized, tf.float32)).copy()
    display_image = Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8), mode="RGB")

    preprocessing = config.get("preprocessing")
    if preprocessing is None:
        preprocessing = normalization.get("type")
    if preprocessing in {"resnet50_caffe", "resnet50_caffe_preprocess_input"}:
        preprocessing = "resnet50_caffe"
    elif preprocessing is None:
        preprocessing = "rescale_1_255" if config.get("rescaling") == "1/255" else "rescale_1_255"
    if preprocessing == "rescale_1_255":
        pixels /= 255.0
    elif preprocessing == "resnet50_caffe":
        pixels = tf.keras.applications.resnet50.preprocess_input(pixels)
    else:
        raise ValueError(f"Unsupported image preprocessing mode: {preprocessing}")
    expected_range = config.get("input_range", normalization.get("output_range_approx", [0, 1]))
    actual_min = float(np.min(pixels))
    actual_max = float(np.max(pixels))
    range_tolerance = 0.5 if "output_range_approx" in normalization else 0.0
    if actual_min < expected_range[0] - range_tolerance or actual_max > expected_range[1] + range_tolerance:
        raise ValueError(
            "Preprocessed image range "
            f"[{actual_min:.6g}, {actual_max:.6g}] is outside configured range "
            f"[{expected_range[0]}, {expected_range[1]}] (preprocessing={preprocessing!r})"
        )
    return np.expand_dims(pixels, axis=0), display_image


def make_gradcam_heatmap(image_batch: np.ndarray, state) -> np.ndarray:
    model = state.model
    backbone = state.backbone
    target_name = state.gradcam["target_layer"]
    target_layer = backbone.get_layer(target_name)
    grad_model = tf.keras.Model(
        inputs=backbone.input,
        outputs=[target_layer.output, backbone.output],
    )

    with tf.GradientTape() as tape:
        convolution_outputs, backbone_output = grad_model(image_batch, training=False)
        tape.watch(convolution_outputs)
        output = backbone_output
        for layer in state.model_top_layers:
            output = layer(output, training=False)
        predicted_index = tf.argmax(output[0])
        class_score = output[:, predicted_index]

    gradients = tape.gradient(class_score, convolution_outputs)
    pooled_gradients = tf.reduce_mean(gradients, axis=(0, 1, 2))
    feature_maps = convolution_outputs[0]
    heatmap = tf.reduce_sum(feature_maps * pooled_gradients[tf.newaxis, tf.newaxis, :], axis=-1)
    if state.gradcam.get("positive_activations_only", True):
        heatmap = tf.maximum(heatmap, 0)
    heatmap = heatmap / (tf.reduce_max(heatmap) + tf.keras.backend.epsilon())
    resized = tf.image.resize(heatmap[..., tf.newaxis], state.gradcam["display_heatmap_size"]).numpy().squeeze()
    return np.clip(resized, 0, 1)


def encode_gradcam_overlay(display_image: Image.Image, heatmap: np.ndarray, alpha: float) -> str:
    normalized_heatmap = np.clip(heatmap, 0.0, 1.0)
    # Match the AIML notebook's jet colormap and transparent overlay rendering.
    color_map = (colormaps["jet"](normalized_heatmap)[..., :3] * 255).astype(np.uint8)
    heat_image = Image.fromarray(color_map, mode="RGB").resize(display_image.size, Image.Resampling.BILINEAR)
    overlay = Image.blend(display_image.convert("RGB"), heat_image, float(alpha))
    buffer = io.BytesIO()
    overlay.save(buffer, format="PNG", optimize=True)
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def run_model(image_bytes: bytes, state) -> dict:
    started = time.perf_counter()
    batch, display_image = preprocess_image(image_bytes, state.preprocessing)
    probabilities = state.model.predict(batch, verbose=0)[0]
    if not np.all(np.isfinite(probabilities)) or np.any(probabilities < 0) or np.any(probabilities > 1):
        raise RuntimeError("Model output is not a finite probability vector")
    if not np.isclose(float(np.sum(probabilities)), 1.0, atol=1e-3):
        raise RuntimeError("Model output probabilities do not sum to 1")
    predicted_index = int(np.argmax(probabilities))
    overlay_url = None
    if state.gradcam:
        heatmap = make_gradcam_heatmap(batch, state)
        overlay_url = encode_gradcam_overlay(display_image, heatmap, state.gradcam.get("overlay_alpha", 0.45))
    elapsed_ms = round((time.perf_counter() - started) * 1000)

    return {
        "prediction": {
            "predictedClass": state.class_names[predicted_index],
            "confidence": float(probabilities[predicted_index]),
        },
        "classProbabilities": [
            {"className": class_name, "probability": float(probability)}
            for class_name, probability in zip(state.class_names, probabilities, strict=True)
        ],
        "gradCamUrl": overlay_url,
        "model": {"name": state.model_name, "version": state.model_version},
        "processingTimeMs": elapsed_ms,
    }


@app.post("/analyze")
async def analyze(request: AnalyzeRequest, authorization: Annotated[str | None, Header()] = None):
    if not SERVICE_API_KEY:
        raise HTTPException(status_code=503, detail="AI_SERVICE_API_KEY is not configured")
    if authorization != f"Bearer {SERVICE_API_KEY}":
        raise HTTPException(status_code=401, detail="Unauthorized AI service request")

    if request.format.lower() not in {"png", "jpg", "jpeg"}:
        raise HTTPException(status_code=415, detail="Only PNG and JPG images are supported")

    image_url = urlsplit(str(request.imageUrl))
    # Cloudinary's private_download_url uses api.cloudinary.com; delivery URLs
    # may use res.cloudinary.com. Reject all other hosts to prevent SSRF.
    if image_url.scheme != "https" or image_url.hostname not in {"api.cloudinary.com", "res.cloudinary.com"}:
        raise HTTPException(status_code=400, detail="Only private HTTPS Cloudinary image URLs are accepted")

    try:
        async with httpx.AsyncClient(timeout=REQUEST_TIMEOUT, follow_redirects=False) as client:
            upstream = await client.get(str(request.imageUrl))
    except httpx.TimeoutException as error:
        raise HTTPException(status_code=504, detail="Timed out fetching private MRI image") from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Unable to fetch private MRI image") from error

    if upstream.status_code != 200:
        raise HTTPException(status_code=502, detail="Private MRI image could not be retrieved")
    if len(upstream.content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="MRI image exceeds the 50 MB limit")
    if not upstream.content:
        raise HTTPException(status_code=400, detail="MRI image is empty")

    try:
        result = await run_in_threadpool(run_model, upstream.content, app.state)
    except (OSError, ValueError) as error:
        logger.warning(
            "MRI image preprocessing failed (format=%s, bytes=%d, content_type=%s, error=%s: %s)",
            request.format,
            len(upstream.content),
            upstream.headers.get("content-type", "unknown"),
            type(error).__name__,
            str(error)[:240],
        )
        raise HTTPException(status_code=400, detail="MRI image could not be decoded or preprocessed") from error
    except Exception as error:
        raise HTTPException(status_code=500, detail="Model inference failed") from error

    return result
