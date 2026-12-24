"""Find the current user's Desktop library, also from the standalone pack tools."""

from pathlib import Path
import os, sys


def desktops():
    home = Path.home()
    yield home / "Desktop"
    if sys.platform == "win32":
        import ctypes

        buf = ctypes.create_unicode_buffer(32768)
        if (
            ctypes.windll.shell32.SHGetFolderPathW(None, 0x10, None, 0, buf) == 0
            and buf.value
        ):
            yield Path(buf.value)
    for key in ("OneDrive", "OneDriveCommercial", "OneDriveConsumer"):
        if os.getenv(key):
            yield Path(os.environ[key]) / "Desktop"
    yield home / "OneDrive/Desktop"


def location(root=None):
    override = root or os.getenv("VFX_VAULT")
    package = Path(__file__).resolve().parents[2]
    embedded = package.parent.parent
    options = [Path(override).expanduser()] if override else []
    if not override:
        if package.name == "Toolkit" and package.parent.name == "Assets":
            options.append(embedded)
        options.extend(d / "VFX Vault" for d in desktops())
        options.append(package.parent / "VFX Vault")
    for folder in options:
        for p in (folder / "VFX", folder):
            if (
                (p / "Roblox Files").is_dir()
                or (p / "VFX Library.md").is_file()
                or (p / ".obsidian").is_dir()
            ):
                return p.resolve()
        if override and folder.is_dir() and next(folder.rglob("*.md"), None):
            return folder.resolve()
    raise FileNotFoundError(
        f"VFX Vault not found at {options[0]}. The vault is separate. Pass --vault or set VFX_VAULT, or use doctor --standalone to check the skill alone."
    )
