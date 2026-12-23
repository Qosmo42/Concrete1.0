"""Validate downloaded sample videos, extract representative JPG frames, and optionally test NETRA.

Usage (inside activated .venv):
    python scripts/prepare_sample_dataset.py
    python scripts/prepare_sample_dataset.py --frames-per-video 8 --test-netra
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone
from pathlib import Path

import cv2

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from config.settings import DEFAULT_MODEL_NAME, OUTPUTS_DIR, SAMPLE_VIDEOS_DIR
from modules.netra.detection import process_video_stream
from utils.dataset_utils import (
    SAMPLE_IMAGES_DIR,
    SAMPLE_METADATA_PATH,
    list_sample_videos,
    load_sample_metadata,
    save_sample_metadata,
)
from utils.video_utils import get_video_metadata


def extract_representative_frames(
    video_path: Path,
    output_dir: Path,
    num_frames: int = 6,
) -> list[Path]:
    """Decode and save evenly spaced JPG frames from a real video using OpenCV."""
    output_dir.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Could not open video for frame extraction: {video_path}")

    saved: list[Path] = []
    try:
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        if total <= 0:
            # Fallback: read sequentially and keep every 30th frame up to num_frames.
            idx = 0
            while len(saved) < num_frames:
                ok, frame = cap.read()
                if not ok or frame is None:
                    break
                if idx % 30 == 0:
                    out_file = output_dir / f"{video_path.stem}_frame_{idx:05d}.jpg"
                    if cv2.imwrite(str(out_file), frame):
                        saved.append(out_file)
                idx += 1
            return saved

        count = max(1, min(num_frames, total))
        indices = sorted({int(round(i * (total - 1) / max(1, count - 1))) for i in range(count)})
        for frame_idx in indices:
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue
            out_file = output_dir / f"{video_path.stem}_frame_{frame_idx:05d}.jpg"
            if cv2.imwrite(str(out_file), frame):
                saved.append(out_file)
        return saved
    finally:
        cap.release()


def verify_extracted_images(image_paths: list[Path]) -> tuple[int, list[str]]:
    """Confirm each extracted image is readable by OpenCV."""
    ok_count = 0
    errors: list[str] = []
    for p in image_paths:
        img = cv2.imread(str(p))
        if img is None or img.size == 0:
            errors.append(f"Unreadable image: {p}")
        else:
            ok_count += 1
    return ok_count, errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate sample videos and extract JPG frames.")
    parser.add_argument("--frames-per-video", type=int, default=6, help="Frames to extract per video (default: 6)")
    parser.add_argument("--test-netra", action="store_true", help="Run a 30-frame NETRA smoke test on the first valid video")
    parser.add_argument("--model", type=str, default=DEFAULT_MODEL_NAME, help="YOLO weights for --test-netra")
    args = parser.parse_args()

    videos = list_sample_videos(SAMPLE_VIDEOS_DIR)
    if not videos:
        print(f"No video files found under {SAMPLE_VIDEOS_DIR}.")
        print("Download MP4 clips listed in data/dataset_sources/SOURCES.md first.")
        return 1

    metadata_map = load_sample_metadata(SAMPLE_METADATA_PATH)
    now_date = datetime.now(timezone.utc).date().isoformat()
    extracted_root = SAMPLE_IMAGES_DIR / "extracted_frames"
    valid_videos: list[Path] = []
    total_images_ok = 0

    print(f"Found {len(videos)} video file(s). Validating with OpenCV...\n")
    for item in videos:
        try:
            meta = get_video_metadata(item.path)
            target_dir = extracted_root / f"{item.category}_{item.path.stem}"
            frames = extract_representative_frames(
                item.path, target_dir, num_frames=max(1, args.frames_per_video)
            )
            ok_imgs, img_errors = verify_extracted_images(frames)
            total_images_ok += ok_imgs
            valid_videos.append(item.path)

            existing = metadata_map.get(item.filename, {})
            metadata_map[item.filename] = {
                "filename": item.filename,
                "relative_path": f"data/sample_videos/{item.relative_path}",
                "source_url": existing.get("source_url", "Manual local file (add source URL)"),
                "download_date": existing.get("download_date") or now_date,
                "license_attribution": existing.get("license_attribution", "Verify source license manually"),
                "scenario_category": item.category,
                "approx_duration_s": round(meta.duration_s, 2),
                "resolution": f"{meta.width}x{meta.height}",
                "fps": round(meta.fps, 2),
                "visible_objects_or_interactions": existing.get(
                    "visible_objects_or_interactions",
                    "Pending manual visual review.",
                ),
                "harp_suitable": existing.get("harp_suitable", "Pending manual verification."),
            }

            print(
                f"[OK] {item.relative_path} | {meta.width}x{meta.height} | "
                f"{meta.fps:.1f} FPS | {meta.duration_s:.1f}s | extracted {ok_imgs} JPG(s)"
            )
            for err in img_errors:
                print(f"     [WARN] {err}")
        except Exception as exc:
            print(f"[SKIP] {item.relative_path} | Reason: {exc}")

    save_sample_metadata(list(metadata_map.values()), SAMPLE_METADATA_PATH)
    print(f"\nUpdated metadata: {SAMPLE_METADATA_PATH}")
    print(f"Valid videos: {len(valid_videos)} / {len(videos)} | Verified extracted images: {total_images_ok}")

    if args.test_netra and valid_videos:
        first_video = valid_videos[0]
        out_path = OUTPUTS_DIR / f"{first_video.stem}_netra_smoketest.mp4"
        print(f"\nRunning 30-frame NETRA smoke test on {first_video.name} with {args.model}...")
        count = 0
        det_total = 0
        for packet in process_video_stream(
            video_path=first_video,
            model_name=args.model,
            max_frames=30,
            output_video_path=out_path,
        ):
            count = packet.frame_index
            det_total += len(packet.detections)
        print(f"[OK] NETRA processed {count} frame(s), {det_total} total detection(s). Saved: {out_path}")

    return 0 if valid_videos else 1


if __name__ == "__main__":
    raise SystemExit(main())
