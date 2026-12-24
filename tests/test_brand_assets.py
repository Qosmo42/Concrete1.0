from pathlib import Path
import struct

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"


def _png_info(path: Path):
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    assert data[12:16] == b"IHDR"
    width, height, bit_depth, color_type = struct.unpack(">IIBB", data[16:26])
    return data, width, height, bit_depth, color_type


def test_sidebar_mark_is_square_rgba_png_with_transparency_channel():
    _, width, height, bit_depth, color_type = _png_info(ASSETS / "app.png")
    assert width == height == 512
    assert bit_depth == 8
    assert color_type == 6  # RGBA; transparent background is supported.


def test_full_horizontal_brand_is_available_as_rgba_png():
    _, width, height, bit_depth, color_type = _png_info(ASSETS / "brand-horizontal.png")
    assert width > height
    assert bit_depth == 8
    assert color_type == 6


def test_windows_icon_is_valid_multiresolution_ico():
    data = (ASSETS / "app.ico").read_bytes()
    reserved, image_type, count = struct.unpack("<HHH", data[:6])
    assert reserved == 0
    assert image_type == 1
    assert count >= 7


def test_interface_window_and_pyinstaller_use_replaced_brand_assets():
    main_window = (ROOT / "src/parkflow/presentation/main_window.py").read_text(encoding="utf-8")
    main = (ROOT / "src/parkflow/main.py").read_text(encoding="utf-8")
    spec = (ROOT / "pyinstaller.spec").read_text(encoding="utf-8")
    assert 'asset_path("app.png")' in main_window
    assert 'asset_path("app.ico")' in main_window
    assert 'asset_path("app.ico")' in main
    assert "assets' / 'app.ico" in spec
