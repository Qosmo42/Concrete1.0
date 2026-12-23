"""Unit tests for sample dataset discovery, upload, tagging, and metadata helpers."""

import io
from PIL import Image

from utils.dataset_utils import (
    assign_image_category,
    get_gallery_summary,
    is_valid_image_file,
    list_sample_images,
    list_sample_videos,
    load_sample_metadata,
    save_sample_metadata,
    save_uploaded_dataset_image,
)


def _make_png_bytes(width: int = 64, height: int = 48) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color=(20, 80, 120)).save(buf, format="PNG")
    return buf.getvalue()


def test_list_sample_videos_discovers_categories(tmp_path):
    vdir = tmp_path / "sample_videos"
    (vdir / "bus_obstruction").mkdir(parents=True)
    (vdir / "normal_traffic").mkdir(parents=True)
    (vdir / "bus_obstruction" / "clip1.mp4").write_bytes(b"fake-video-bytes")
    (vdir / "normal_traffic" / "clip2.avi").write_bytes(b"fake-video-bytes")
    (vdir / "normal_traffic" / "empty.mp4").write_bytes(b"")  # ignored
    (vdir / "normal_traffic" / ".gitkeep").write_bytes(b"")  # ignored
    (vdir / "normal_traffic" / "notes.txt").write_text("ignore me", encoding="utf-8")

    items = list_sample_videos(vdir)
    assert len(items) == 2
    assert {i.category for i in items} == {"bus_obstruction", "normal_traffic"}
    assert {i.filename for i in items} == {"clip1.mp4", "clip2.avi"}


def test_list_sample_images_supports_webp_and_skips_invalid(tmp_path):
    idir = tmp_path / "sample_images"
    (idir / "pedestrians").mkdir(parents=True)
    (idir / "extracted_frames" / "sub").mkdir(parents=True)
    (idir / "pedestrians" / "p1.png").write_bytes(_make_png_bytes())
    (idir / "pedestrians" / "zero.jpg").write_bytes(b"")  # ignored
    (idir / "pedestrians" / "corrupt.jpg").write_bytes(b"not-an-image")
    (idir / "pedestrians" / ".gitkeep").write_bytes(b"")

    webp_buf = io.BytesIO()
    Image.new("RGB", (32, 32), color=(40, 40, 40)).save(webp_buf, format="WEBP")
    (idir / "extracted_frames" / "sub" / "f1.webp").write_bytes(webp_buf.getvalue())

    valid_items = list_sample_images(idir, validate_integrity=True, include_metadata_tags=False)
    assert len(valid_items) == 2
    assert {i.filename for i in valid_items} == {"p1.png", "f1.webp"}
    assert not is_valid_image_file(idir / "pedestrians" / "corrupt.jpg")


def test_upload_manual_tag_and_summary(tmp_path):
    idir = tmp_path / "sample_images"
    vdir = tmp_path / "sample_videos"
    meta_path = idir / "image_metadata.json"
    vdir.mkdir(parents=True)
    (vdir / "sample.mp4").write_bytes(b"video-data")

    saved = save_uploaded_dataset_image(
        raw_bytes=_make_png_bytes(80, 60),
        original_name="street_scene.png",
        category="extracted_frames",
        base_dir=idir,
        metadata_path=meta_path,
    )
    assert saved.exists()

    assign_image_category(
        filename=saved.name,
        image_path=saved,
        new_category="intersections",
        copy_file=False,
        base_dir=idir,
        metadata_path=meta_path,
    )

    inter_imgs = list_sample_images(
        idir, category="intersections", include_metadata_tags=True, metadata_path=meta_path
    )
    assert len(inter_imgs) == 1
    assert inter_imgs[0].filename == saved.name

    summary = get_gallery_summary(idir, vdir, metadata_path=meta_path)
    assert summary["total_unique_images"] == 1
    assert summary["source_videos"] == 1
    assert summary["categories_populated"] == 2


def test_save_and_load_sample_metadata(tmp_path):
    meta_file = tmp_path / "sample_videos_metadata.json"
    save_sample_metadata(
        [
            {
                "filename": "clip1.mp4",
                "scenario_category": "bus_obstruction",
                "approx_duration_s": 12.5,
                "resolution": "1280x720",
            }
        ],
        metadata_path=meta_file,
    )
    loaded = load_sample_metadata(meta_file)
    assert "clip1.mp4" in loaded
    assert loaded["clip1.mp4"]["resolution"] == "1280x720"


def test_list_missing_dir_returns_empty(tmp_path):
    assert list_sample_videos(tmp_path / "nonexistent") == []
    assert list_sample_images(tmp_path / "nonexistent") == []
    assert load_sample_metadata(tmp_path / "nonexistent.json") == {}
