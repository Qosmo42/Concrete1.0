"""Reusable DRISHTI Video Verification, Frame Extraction & Image Organization Script.

Can be executed from the terminal OR imported directly by the Streamlit dashboard's
"Extract Frames from Videos" action so both share identical battle-tested logic.

Usage (Windows PowerShell inside activated .venv):
    python scripts/extract_sample_frames.py
    python scripts/extract_sample_frames.py --frames-per-video 12 --verify-netra
    python scripts/extract_sample_frames.py --no-categorize
"""

from __future__ import annotations

import argparse
import csv
import json
import shutil
import sys
from pathlib import Path
from typing import Any, Callable

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from config.settings import (
    DATA_DIR,
    DEFAULT_CONFIDENCE,
    DEFAULT_MODEL_NAME,
    OUTPUTS_DIR,
    SAMPLE_VIDEOS_DIR,
)
from modules.netra.detection import detect_image, load_yolo_model, process_video_stream
from utils.dataset_utils import (
    IMAGE_METADATA_PATH,
    SAMPLE_IMAGES_DIR,
    load_image_metadata,
    save_image_metadata,
)

SUPPORTED_EXTENSIONS: tuple[str, ...] = (".mp4", ".avi", ".mov", ".mkv", ".webm")
INVENTORY_CSV_PATH: Path = DATA_DIR / "dataset_sources" / "video_inventory.csv"
EXTRACTED_DIR: Path = SAMPLE_IMAGES_DIR / "extracted_frames"

CATEGORY_DIRS: tuple[str, ...] = (
    "buses",
    "cars",
    "pedestrians",
    "motorcycles",
    "road_obstructions",
    "intersections",
)

# COCO class -> image category folder (candidate tag only; never exclusive scene label)
CLASS_TO_CATEGORY: dict[str, str] = {
    "person": "pedestrians",
    "motorcycle": "motorcycles",
    "car": "cars",
    "bus": "buses",
}


def find_sample_videos(base_dir: Path = SAMPLE_VIDEOS_DIR) -> list[Path]:
    """Recursively find all non-empty supported video files under ``base_dir``."""
    if not base_dir.exists():
        return []
    return sorted(
        p
        for p in base_dir.rglob("*")
        if p.is_file()
        and p.name != ".gitkeep"
        and p.suffix.lower() in SUPPORTED_EXTENSIONS
        and p.stat().st_size > 0
    )


def inspect_video(video_path: Path, base_dir: Path = SAMPLE_VIDEOS_DIR) -> dict[str, Any]:
    """Verify a video file with OpenCV without fabricating metadata."""
    rel_path = str(video_path.relative_to(base_dir)).replace("\\", "/")
    record: dict[str, Any] = {
        "filename": video_path.name,
        "relative_path": f"data/sample_videos/{rel_path}",
        "duration_s": "",
        "fps": "",
        "resolution": "",
        "frame_count": "",
        "read_status": "ERROR",
        "error": "",
    }

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        record["error"] = "cv2.VideoCapture failed to open file"
        return record

    try:
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)

        ok, first_frame = cap.read()
        if not ok or first_frame is None or first_frame.size == 0:
            record["error"] = "Video opened but first frame could not be read"
            return record

        if width <= 0 or height <= 0:
            height, width = first_frame.shape[:2]

        if frame_count <= 0:
            counted = 1
            while True:
                ok_next, _ = cap.read()
                if not ok_next:
                    break
                counted += 1
            frame_count = counted

        safe_fps = fps if fps > 0 else 0.0
        duration_s = (frame_count / safe_fps) if safe_fps > 0 else 0.0

        record.update(
            {
                "duration_s": f"{duration_s:.2f}" if safe_fps > 0 else "",
                "fps": f"{safe_fps:.2f}" if safe_fps > 0 else "unknown",
                "resolution": f"{width}x{height}",
                "frame_count": str(frame_count),
                "read_status": "OK",
                "error": "",
            }
        )
        return record
    except Exception as exc:
        record["error"] = str(exc)
        return record
    finally:
        cap.release()


def write_inventory_csv(rows: list[dict[str, Any]], csv_path: Path = INVENTORY_CSV_PATH) -> Path:
    """Write actual OpenCV-verified video inventory to CSV."""
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "filename",
        "relative_path",
        "duration_s",
        "fps",
        "resolution",
        "frame_count",
        "read_status",
        "error",
    ]
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow({k: row.get(k, "") for k in fieldnames})
    return csv_path


def _frame_is_usable(frame: np.ndarray, min_mean: float = 12.0, min_std: float = 8.0) -> bool:
    """Reject completely black, near-black, or flat/corrupted frames."""
    if frame is None or frame.size == 0:
        return False
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    return float(gray.mean()) >= min_mean and float(gray.std()) >= min_std


def _make_signature(frame: np.ndarray) -> np.ndarray:
    """Compute a small grayscale thumbnail for near-duplicate rejection."""
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    return cv2.resize(gray, (64, 36), interpolation=cv2.INTER_AREA).astype(np.float32)


def _is_near_duplicate(
    sig: np.ndarray,
    existing_sigs: list[np.ndarray],
    mad_threshold: float = 6.0,
) -> bool:
    for prev in existing_sigs:
        if float(np.mean(np.abs(sig - prev))) < mad_threshold:
            return True
    return False


def _sanitize_stem(name: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in ("-", "_") else "_" for ch in name)
    return cleaned.strip("_") or "video"


def extract_frames_from_video(
    video_path: Path,
    video_label: str,
    rel_video_path: str,
    output_dir: Path,
    target_frames: int = 12,
    jpeg_quality: int = 95,
    mad_threshold: float = 6.0,
    force: bool = False,
) -> tuple[list[dict[str, Any]], int, int]:
    """Extract evenly spaced, usable, non-duplicate JPG frames from a video.

    Returns ``(entries, newly_extracted_count, skipped_existing_count)``.
    """
    output_dir.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video: {video_path}")

    entries: list[dict[str, Any]] = []
    newly_extracted = 0
    skipped_existing = 0
    kept_sigs: list[np.ndarray] = []

    try:
        fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        if total <= 0:
            raise RuntimeError("Frame count unavailable or zero.")

        oversample = min(total, max(target_frames, int(target_frames * 2.5)))
        if oversample == 1:
            candidate_indices = [0]
        else:
            candidate_indices = sorted(
                {int(round(i * (total - 1) / (oversample - 1))) for i in range(oversample)}
            )

        slot_idx = 0
        for frame_idx in candidate_indices:
            if slot_idx >= target_frames:
                break

            out_name = f"{video_label}_frame_{slot_idx + 1:03d}.jpg"
            out_path = output_dir / out_name

            if out_path.exists() and not force:
                existing_img = cv2.imread(str(out_path))
                if existing_img is not None and existing_img.size > 0:
                    eh, ew = existing_img.shape[:2]
                    kept_sigs.append(_make_signature(existing_img))
                    skipped_existing += 1
                    slot_idx += 1
                    ts = (frame_idx / fps) if fps > 0 else None
                    entries.append(
                        {
                            "filename": out_name,
                            "relative_path": f"data/sample_images/extracted_frames/{out_name}",
                            "category": "extracted_frames",
                            "categories": ["extracted_frames"],
                            "source_video": video_path.name,
                            "source_video_path": rel_video_path,
                            "frame_index": frame_idx,
                            "timestamp_s": round(ts, 2) if ts is not None else None,
                            "width": int(ew),
                            "height": int(eh),
                            "origin_type": "extracted_video_frame",
                            "extraction_method": "existing_verified_jpg",
                            "detected_objects": [],
                            "detection_labels": [],
                            "classification_method": "pending",
                            "classification_uncertainty": "Verify visually; existing extracted frame preserved.",
                        }
                    )
                    continue

            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
            ok, frame = cap.read()
            if not ok or not _frame_is_usable(frame):
                continue

            sig = _make_signature(frame)
            if _is_near_duplicate(sig, kept_sigs, mad_threshold=mad_threshold):
                continue

            write_ok = cv2.imwrite(
                str(out_path),
                frame,
                [int(cv2.IMWRITE_JPEG_QUALITY), int(jpeg_quality)],
            )
            if not write_ok:
                continue

            fh, fw = frame.shape[:2]
            kept_sigs.append(sig)
            newly_extracted += 1
            slot_idx += 1
            ts = (frame_idx / fps) if fps > 0 else None
            entries.append(
                {
                    "filename": out_name,
                    "relative_path": f"data/sample_images/extracted_frames/{out_name}",
                    "category": "extracted_frames",
                    "categories": ["extracted_frames"],
                    "source_video": video_path.name,
                    "source_video_path": rel_video_path,
                    "frame_index": frame_idx,
                    "timestamp_s": round(ts, 2) if ts is not None else None,
                    "width": int(fw),
                    "height": int(fh),
                    "origin_type": "extracted_video_frame",
                    "extraction_method": f"opencv_even_interval_q{jpeg_quality}_dedup",
                    "detected_objects": [],
                    "detection_labels": [],
                    "classification_method": "pending",
                    "classification_uncertainty": "Not yet classified; preserved in extracted_frames for review.",
                }
            )
        return entries, newly_extracted, skipped_existing
    finally:
        cap.release()


def categorize_with_netra(
    entries: list[dict[str, Any]],
    model: Any,
    conf: float = DEFAULT_CONFIDENCE,
) -> dict[str, int]:
    """Tag extracted frames with visible YOLO detections and copy into category folders.

    Original extracted frames inside ``extracted_frames/`` are never deleted.
    ``intersections`` is intentionally NOT auto-assigned.
    """
    for cat in CATEGORY_DIRS:
        (SAMPLE_IMAGES_DIR / cat).mkdir(parents=True, exist_ok=True)

    counts: dict[str, int] = {cat: 0 for cat in CATEGORY_DIRS}

    for entry in entries:
        img_path = EXTRACTED_DIR / entry["filename"]
        if not img_path.exists():
            continue

        result = detect_image(img_path, conf=conf, model=model)
        categories: list[str] = ["extracted_frames"]
        det_summary: list[dict[str, Any]] = []
        labels_seen: list[str] = []

        for det in result.detections:
            det_summary.append(
                {
                    "class": det.class_name,
                    "confidence": round(det.confidence, 3),
                    "xyxy": list(det.xyxy),
                }
            )
            if det.class_name not in labels_seen:
                labels_seen.append(det.class_name)
            cat_folder = CLASS_TO_CATEGORY.get(det.class_name)
            if cat_folder and cat_folder not in categories:
                categories.append(cat_folder)

        # Conservative note: road_obstructions is ONLY tagged when a visible bus/truck is detected
        # (never inferred from hidden assumptions); user should review visually.
        for cat in categories:
            if cat == "extracted_frames":
                continue
            dest = SAMPLE_IMAGES_DIR / cat / entry["filename"]
            if not dest.exists():
                shutil.copy2(img_path, dest)
            counts[cat] = counts.get(cat, 0) + 1

        entry["width"] = result.width
        entry["height"] = result.height
        entry["categories"] = categories
        entry["category"] = categories[1] if len(categories) > 1 else "extracted_frames"
        entry["detected_objects"] = det_summary
        entry["detection_labels"] = labels_seen
        entry["classification_method"] = f"netra_yolo_conf_{conf:.2f}"

        if len(categories) == 1:
            entry["classification_uncertainty"] = (
                "No target road-user classes met confidence threshold; preserved in extracted_frames "
                "for manual tagging."
            )
        else:
            entry["classification_uncertainty"] = (
                "Candidate category tag(s) from visible YOLO detections (not exclusive scene labels). "
                "road_obstructions and intersections require manual review."
            )

    return counts


def run_extraction_pipeline(
    frames_per_video: int = 12,
    jpeg_quality: int = 95,
    conf: float = DEFAULT_CONFIDENCE,
    model_name: str = DEFAULT_MODEL_NAME,
    categorize: bool = True,
    force: bool = False,
    verify_netra: bool = False,
    model: Any | None = None,
    progress_callback: Callable[[float, str], None] | None = None,
) -> dict[str, Any]:
    """Run full video verification, frame extraction, optional categorization, and metadata save."""
    videos = find_sample_videos(SAMPLE_VIDEOS_DIR)
    summary: dict[str, Any] = {
        "videos_discovered": len(videos),
        "videos_processed": 0,
        "videos_failed": 0,
        "newly_extracted": 0,
        "reused_existing": 0,
        "total_frames_ready": 0,
        "category_counts": {cat: 0 for cat in CATEGORY_DIRS},
        "errors": [],
        "model_warning": None,
        "inventory_csv": str(INVENTORY_CSV_PATH),
        "metadata_json": str(IMAGE_METADATA_PATH),
    }

    if not videos:
        summary["errors"].append(f"No video files found under {SAMPLE_VIDEOS_DIR}.")
        return summary

    def _emit(frac: float, msg: str) -> None:
        if progress_callback is not None:
            progress_callback(max(0.0, min(1.0, frac)), msg)

    inventory_rows: list[dict[str, Any]] = []
    valid_videos: list[tuple[Path, str, str]] = []

    for idx, vpath in enumerate(videos, start=1):
        _emit(0.05 + 0.15 * (idx / len(videos)), f"Verifying video {idx}/{len(videos)}: {vpath.name}")
        info = inspect_video(vpath, SAMPLE_VIDEOS_DIR)
        inventory_rows.append(info)
        if info["read_status"] == "OK":
            label = f"video{idx}_{_sanitize_stem(vpath.stem)[:28]}"
            valid_videos.append((vpath, label, info["relative_path"]))
        else:
            summary["videos_failed"] += 1
            summary["errors"].append(f"{vpath.name}: {info['error']}")

    write_inventory_csv(inventory_rows, INVENTORY_CSV_PATH)

    existing_meta = load_image_metadata(IMAGE_METADATA_PATH)
    # Preserve manually uploaded images so re-extraction never wipes them!
    preserved_uploads: list[dict[str, Any]] = [
        entry
        for entry in existing_meta.values()
        if entry.get("origin_type") == "user_uploaded_photo"
    ]
    extracted_entries: list[dict[str, Any]] = []

    for v_i, (vpath, label, rel_path) in enumerate(valid_videos, start=1):
        _emit(
            0.22 + 0.45 * (v_i / max(1, len(valid_videos))),
            f"Extracting frames from {vpath.name} ({v_i}/{len(valid_videos)})...",
        )
        try:
            entries, newly, reused = extract_frames_from_video(
                video_path=vpath,
                video_label=label,
                rel_video_path=rel_path,
                output_dir=EXTRACTED_DIR,
                target_frames=max(1, int(frames_per_video)),
                jpeg_quality=max(50, min(100, int(jpeg_quality))),
                force=force,
            )
            summary["videos_processed"] += 1
            summary["newly_extracted"] += newly
            summary["reused_existing"] += reused

            for e in entries:
                prev = existing_meta.get(e["filename"])
                if prev and not force and prev.get("classification_method", "pending") != "pending":
                    extracted_entries.append(prev)
                else:
                    extracted_entries.append(e)
        except Exception as exc:
            summary["videos_failed"] += 1
            summary["errors"].append(f"{vpath.name}: extraction failed -> {exc}")

    yolo_model = model
    if (categorize or verify_netra) and extracted_entries and yolo_model is None:
        try:
            _emit(0.72, f"Loading YOLO model ({model_name}) for visible-object tagging...")
            yolo_model = load_yolo_model(model_name)
        except Exception as exc:
            summary["model_warning"] = (
                f"Could not load YOLO model '{model_name}': {exc}. "
                "Extracted frames are saved in extracted_frames/ for manual categorization."
            )

    if categorize and yolo_model is not None and extracted_entries:
        pending = [
            e for e in extracted_entries
            if force or e.get("classification_method", "pending") == "pending"
        ]
        if pending:
            _emit(0.80, f"Tagging {len(pending)} frame(s) with NETRA visible detections...")
            categorize_with_netra(pending, model=yolo_model, conf=conf)

    for e in extracted_entries:
        for c in e.get("categories", []):
            if c in summary["category_counts"]:
                summary["category_counts"][c] += 1

    all_metadata = preserved_uploads + extracted_entries
    save_image_metadata(all_metadata, IMAGE_METADATA_PATH)
    summary["total_frames_ready"] = len(extracted_entries)

    if verify_netra and yolo_model is not None:
        _emit(0.92, "Running NETRA smoke verification on sample videos and images...")
        summary["verification_report"] = run_netra_verification(
            [v[0] for v in valid_videos],
            extracted_entries,
            model=yolo_model,
            conf=conf,
        )

    _emit(1.0, "Frame extraction complete.")
    return summary


def run_netra_verification(
    valid_videos: list[Path],
    extracted_entries: list[dict[str, Any]],
    model: Any,
    conf: float = DEFAULT_CONFIDENCE,
) -> dict[str, Any]:
    """Run actual NETRA checks on up to 2 videos and 5 images; save JSON report."""
    report: dict[str, Any] = {
        "model": DEFAULT_MODEL_NAME,
        "confidence": conf,
        "videos_tested": [],
        "images_tested": [],
    }

    for vpath in valid_videos[:2]:
        frames_done = 0
        det_total = 0
        class_totals: dict[str, int] = {}
        out_video = OUTPUTS_DIR / f"{_sanitize_stem(vpath.stem)}_netra_verified.mp4"
        try:
            for pkt in process_video_stream(
                video_path=vpath,
                conf=conf,
                max_frames=30,
                output_video_path=out_video,
                model=model,
            ):
                frames_done = pkt.frame_index
                det_total += len(pkt.detections)
                for cls_name, cnt in pkt.class_counts.items():
                    class_totals[cls_name] = class_totals.get(cls_name, 0) + cnt
            report["videos_tested"].append(
                {
                    "video": vpath.name,
                    "status": "OK",
                    "frames_processed": frames_done,
                    "total_detections": det_total,
                    "class_counts": class_totals,
                    "annotated_output": str(out_video),
                }
            )
        except Exception as exc:
            report["videos_tested"].append(
                {"video": vpath.name, "status": "ERROR", "error": str(exc)}
            )

    for entry in extracted_entries[:5]:
        img_path = EXTRACTED_DIR / entry["filename"]
        try:
            res = detect_image(img_path, conf=conf, model=model)
            out_img = OUTPUTS_DIR / f"img_verify_{img_path.name}"
            OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
            cv2.imwrite(str(out_img), res.annotated_bgr)
            report["images_tested"].append(
                {
                    "image": img_path.name,
                    "status": "OK",
                    "detection_count": len(res.detections),
                    "class_counts": res.class_counts,
                    "inference_ms": round(res.inference_ms, 2),
                    "annotated_output": str(out_img),
                }
            )
        except Exception as exc:
            report["images_tested"].append(
                {"image": img_path.name, "status": "ERROR", "error": str(exc)}
            )

    OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)
    report_path = OUTPUTS_DIR / "netra_verification_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verify DRISHTI sample videos, extract 10–15 non-duplicate JPG frames, and organize images."
    )
    parser.add_argument("--frames-per-video", type=int, default=12, help="Frames per valid video (default: 12)")
    parser.add_argument("--jpeg-quality", type=int, default=95, help="JPG quality 50–100 (default: 95)")
    parser.add_argument("--conf", type=float, default=DEFAULT_CONFIDENCE, help="YOLO confidence threshold")
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL_NAME, help="YOLO weights path/name")
    parser.add_argument("--no-categorize", action="store_true", help="Skip NETRA auto-categorization")
    parser.add_argument("--force", action="store_true", help="Overwrite previously extracted frames")
    parser.add_argument("--verify-netra", action="store_true", help="Run smoke test on 2 videos & 5 images")
    args = parser.parse_args()

    result = run_extraction_pipeline(
        frames_per_video=args.frames_per_video,
        jpeg_quality=args.jpeg_quality,
        conf=args.conf,
        model_name=args.model,
        categorize=not args.no_categorize,
        force=args.force,
        verify_netra=args.verify_netra,
        progress_callback=lambda frac, msg: print(f"[{int(frac * 100):3d}%] {msg}"),
    )

    print(
        f"\nSummary: {result['videos_processed']}/{result['videos_discovered']} video(s) processed | "
        f"{result['newly_extracted']} newly extracted | {result['reused_existing']} reused | "
        f"{result['total_frames_ready']} total frame(s) ready."
    )
    if result["model_warning"]:
        print(f"[WARN] {result['model_warning']}")
    for err in result["errors"]:
        print(f"[ERROR] {err}")

    return 0 if result["videos_processed"] > 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
