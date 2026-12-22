#!/usr/bin/env python3
"""
Enhanced Chrome Apps — Zero-Dependency Native Messaging Host (macOS & Windows)

Reads Chrome's local WebAppDatabase (`Sync Data/LevelDB`, key prefix
`web_apps-dt-`) and platform PWA metadata using only the Python 3 standard
library. Never locks or modifies Chrome's profile files.
"""

import base64
import json
import os
import plistlib
import re
import struct
import subprocess
import sys
from pathlib import Path

IS_WINDOWS = sys.platform == "win32"
IS_MACOS = sys.platform == "darwin"


def _detect_chrome_user_data() -> Path:
    if IS_WINDOWS:
        local_app_data = os.environ.get("LOCALAPPDATA")
        base = Path(local_app_data) if local_app_data else (Path.home() / "AppData" / "Local")
        return base / "Google" / "Chrome" / "User Data"
    if IS_MACOS:
        return Path.home() / "Library" / "Application Support" / "Google" / "Chrome"
    return Path.home() / ".config" / "google-chrome"


CHROME_USER_DATA = _detect_chrome_user_data()
MAC_CHROME_APPS_DIR = Path.home() / "Applications" / "Chrome Apps.localized"
LEVELDB_TABLE_MAGIC = 0xDB4775248B80FB57
WEB_APP_PREFIXES = (b"web_apps-dt-", b"web_app-dt-")
SAFE_APP_ID_RE = re.compile(r"^[a-z0-9]{1,64}$")


# ---------------------------------------------------------------------------
# Pure-Python Snappy Decompressor (RFC / Google Snappy format)
# ---------------------------------------------------------------------------
def _read_varint(buf: bytes, pos: int):
    result = 0
    shift = 0
    n = len(buf)
    while pos < n:
        b = buf[pos]
        pos += 1
        result |= (b & 0x7F) << shift
        if (b & 0x80) == 0:
            return result, pos
        shift += 7
        if shift > 64:
            raise ValueError("varint overflow")
    raise ValueError("truncated varint")


def snappy_decompress(data: bytes) -> bytes:
    uncompressed_len, pos = _read_varint(data, 0)
    out = bytearray()
    n = len(data)

    while pos < n:
        tag = data[pos]
        pos += 1
        tag_type = tag & 0x03

        if tag_type == 0:
            # Literal
            length = (tag >> 2) + 1
            if length > 60:
                extra = length - 60
                if pos + extra > n:
                    raise ValueError("snappy literal length overflow")
                length = int.from_bytes(data[pos : pos + extra], "little") + 1
                pos += extra
            if pos + length > n:
                raise ValueError("snappy literal data overflow")
            out.extend(data[pos : pos + length])
            pos += length
        else:
            if tag_type == 1:
                length = ((tag >> 2) & 0x07) + 4
                if pos >= n:
                    raise ValueError("snappy copy-1 overflow")
                offset = ((tag & 0xE0) << 3) | data[pos]
                pos += 1
            elif tag_type == 2:
                length = (tag >> 2) + 1
                if pos + 2 > n:
                    raise ValueError("snappy copy-2 overflow")
                offset = int.from_bytes(data[pos : pos + 2], "little")
                pos += 2
            else:
                length = (tag >> 2) + 1
                if pos + 4 > n:
                    raise ValueError("snappy copy-4 overflow")
                offset = int.from_bytes(data[pos : pos + 4], "little")
                pos += 4

            if offset <= 0 or offset > len(out):
                raise ValueError(f"invalid snappy offset {offset}")

            if offset >= length:
                start = len(out) - offset
                out.extend(out[start : start + length])
            else:
                # Overlapping RLE copy
                for _ in range(length):
                    out.append(out[-offset])

    if len(out) != uncompressed_len:
        # Tolerate minor discrepancies only if non-empty, otherwise raise
        if len(out) == 0:
            raise ValueError("snappy length mismatch")
    return bytes(out)


# ---------------------------------------------------------------------------
# Pure-Python Read-Only LevelDB Scanner (.ldb/.sst + .log)
# ---------------------------------------------------------------------------
def _iter_block_entries(block: bytes):
    if len(block) < 4:
        return
    num_restarts = struct.unpack_from("<I", block, len(block) - 4)[0]
    data_end = len(block) - 4 - num_restarts * 4
    if data_end < 0:
        return

    pos = 0
    prev_key = b""
    while pos < data_end:
        try:
            shared, pos = _read_varint(block, pos)
            non_shared, pos = _read_varint(block, pos)
            val_len, pos = _read_varint(block, pos)
        except ValueError:
            break
        if pos + non_shared + val_len > data_end:
            break
        key = prev_key[:shared] + block[pos : pos + non_shared]
        pos += non_shared
        val = block[pos : pos + val_len]
        pos += val_len
        prev_key = key
        yield key, val


def _read_sstable_block(raw: bytes, offset: int, size: int) -> bytes:
    if offset < 0 or size < 0 or offset + size + 1 > len(raw):
        return b""
    block_data = raw[offset : offset + size]
    compression_type = raw[offset + size]
    if compression_type == 0:
        return block_data
    if compression_type == 1:
        return snappy_decompress(block_data)
    return b""


def _scan_sstable(path: Path, records: dict, errors: list = None):
    try:
        raw = path.read_bytes()
    except OSError as exc:
        if errors is not None:
            errors.append(f"read {path.name}: {exc}")
        return
    if len(raw) < 48:
        return

    footer = raw[-48:]
    magic = struct.unpack_from("<Q", footer, 40)[0]
    if magic != LEVELDB_TABLE_MAGIC:
        return

    try:
        _, pos = _read_varint(footer, 0)  # metaindex offset
        _, pos = _read_varint(footer, pos)  # metaindex size
        index_offset, pos = _read_varint(footer, pos)
        index_size, _ = _read_varint(footer, pos)
    except ValueError as exc:
        if errors is not None:
            errors.append(f"footer {path.name}: {exc}")
        return

    try:
        index_block = _read_sstable_block(raw, index_offset, index_size)
    except Exception as exc:
        if errors is not None:
            errors.append(f"index {path.name}: {exc}")
        return

    for _index_key, handle_bytes in _iter_block_entries(index_block):
        try:
            blk_offset, hpos = _read_varint(handle_bytes, 0)
            blk_size, _ = _read_varint(handle_bytes, hpos)
            data_block = _read_sstable_block(raw, blk_offset, blk_size)
        except Exception:
            continue

        for internal_key, val in _iter_block_entries(data_block):
            if len(internal_key) < 8:
                continue
            user_key = internal_key[:-8]
            if not user_key.startswith(WEB_APP_PREFIXES):
                continue
            tag = struct.unpack_from("<Q", internal_key, len(internal_key) - 8)[0]
            val_type = tag & 0xFF
            seq = tag >> 8
            prev = records.get(user_key)
            if prev is None or seq >= prev[0]:
                records[user_key] = (seq, val_type, val)


def _parse_write_batch(payload: bytes, records: dict):
    if len(payload) < 12:
        return
    seq = struct.unpack_from("<Q", payload, 0)[0]
    count = struct.unpack_from("<I", payload, 8)[0]
    pos = 12
    n = len(payload)

    for _ in range(count):
        if pos >= n:
            break
        op_type = payload[pos]
        pos += 1
        try:
            key_len, pos = _read_varint(payload, pos)
            if pos + key_len > n:
                break
            user_key = payload[pos : pos + key_len]
            pos += key_len

            if op_type == 1:  # Put
                val_len, pos = _read_varint(payload, pos)
                if pos + val_len > n:
                    break
                val = payload[pos : pos + val_len]
                pos += val_len
            elif op_type == 0:  # Delete
                val = b""
            else:
                break
        except ValueError:
            break

        if user_key.startswith(WEB_APP_PREFIXES):
            prev = records.get(user_key)
            if prev is None or seq >= prev[0]:
                records[user_key] = (seq, op_type, val)
        seq += 1


def _scan_wal_log(path: Path, records: dict):
    try:
        raw = path.read_bytes()
    except OSError:
        return

    block_size = 32768
    total = len(raw)
    fragment_buf = bytearray()
    in_fragment = False

    for block_start in range(0, total, block_size):
        block = raw[block_start : block_start + block_size]
        pos = 0
        blen = len(block)
        while pos + 7 <= blen:
            length = struct.unpack_from("<H", block, pos + 4)[0]
            rec_type = block[pos + 6]
            pos += 7
            if rec_type == 0 and length == 0:
                break
            if pos + length > blen:
                break
            chunk = block[pos : pos + length]
            pos += length

            if rec_type == 1:  # FULL
                _parse_write_batch(chunk, records)
                in_fragment = False
            elif rec_type == 2:  # FIRST
                fragment_buf = bytearray(chunk)
                in_fragment = True
            elif rec_type == 3:  # MIDDLE
                if in_fragment:
                    fragment_buf.extend(chunk)
            elif rec_type == 4:  # LAST
                if in_fragment:
                    fragment_buf.extend(chunk)
                    _parse_write_batch(bytes(fragment_buf), records)
                    in_fragment = False


def read_web_app_records(leveldb_dir: Path, errors: list = None) -> dict:
    records = {}
    if not leveldb_dir.is_dir():
        if errors is not None:
            errors.append(f"missing dir: {leveldb_dir}")
        return records

    try:
        entries = list(leveldb_dir.iterdir())
    except OSError as exc:
        if errors is not None:
            errors.append(f"iterdir: {exc}")
        return records

    for entry in entries:
        suffix = entry.suffix.lower()
        if suffix in (".ldb", ".sst"):
            _scan_sstable(entry, records, errors)
        elif suffix == ".log":
            _scan_wal_log(entry, records)

    live = {}
    for user_key, (_seq, val_type, val) in records.items():
        if val_type != 1 or not val:
            continue
        app_id = None
        for prefix in WEB_APP_PREFIXES:
            if user_key.startswith(prefix):
                app_id = user_key[len(prefix) :].decode("utf-8", errors="ignore")
                break
        if app_id:
            live[app_id] = val
    return live


# ---------------------------------------------------------------------------
# Minimal Protobuf Wire Decoder for Chromium WebAppProto
# ---------------------------------------------------------------------------
def _decode_proto_fields(data: bytes) -> dict:
    fields = {}
    pos = 0
    n = len(data)
    while pos < n:
        try:
            tag, pos = _read_varint(data, pos)
        except ValueError:
            break
        field_num = tag >> 3
        wire_type = tag & 0x07
        if field_num == 0:
            break

        if wire_type == 0:  # varint
            try:
                val, pos = _read_varint(data, pos)
            except ValueError:
                break
        elif wire_type == 1:  # 64-bit
            if pos + 8 > n:
                break
            val = data[pos : pos + 8]
            pos += 8
        elif wire_type == 2:  # length-delimited
            try:
                length, pos = _read_varint(data, pos)
            except ValueError:
                break
            if pos + length > n:
                break
            val = data[pos : pos + length]
            pos += length
        elif wire_type == 5:  # 32-bit
            if pos + 4 > n:
                break
            val = data[pos : pos + 4]
            pos += 4
        else:
            break

        fields.setdefault(field_num, []).append(val)
    return fields


def _first_str(fields: dict, num: int) -> str:
    vals = fields.get(num)
    if not vals:
        return ""
    for v in vals:
        if isinstance(v, (bytes, bytearray)):
            s = v.decode("utf-8", errors="ignore").strip()
            if s:
                return s
    return ""


def _first_int(fields: dict, num: int):
    vals = fields.get(num)
    if not vals:
        return None
    for v in vals:
        if isinstance(v, int):
            return v
    return None


def parse_web_app_proto(app_id: str, raw: bytes):
    fields = _decode_proto_fields(raw)

    sync_bytes = fields.get(1, [None])[0]
    sync_fields = _decode_proto_fields(sync_bytes) if isinstance(sync_bytes, (bytes, bytearray)) else {}

    start_url = _first_str(sync_fields, 1)
    sync_name = _first_str(sync_fields, 2)
    local_name = _first_str(fields, 2)
    name = local_name or sync_name

    if not start_url and not name:
        return None

    # field 8 is `install_state` (evolved from legacy bool `is_locally_installed`):
    #   0 = SUGGESTED_FROM_ANOTHER_DEVICE (synced only, NOT locally installed)
    #   1 = INSTALLED_WITH_OS_INTEGRATION (locally installed with OS shortcuts)
    #   2 = INSTALLED_WITHOUT_OS_INTEGRATION (locally installed without OS shortcuts)
    install_state = _first_int(fields, 8)
    is_installed = install_state in (1, 2)

    return {
        "id": app_id,
        "name": name or start_url,
        "startUrl": start_url,
        "installed": is_installed,
        "installState": install_state,
    }


# ---------------------------------------------------------------------------
# Platform Chrome Apps Discovery & Launch Helpers
# ---------------------------------------------------------------------------
def scan_macos_bundles() -> dict:
    """
    Returns a map of `app_id -> list of bundle dicts` from
    ~/Applications/Chrome Apps.localized/*.app (macOS only).
    """
    bundles = {}
    if not IS_MACOS or not MAC_CHROME_APPS_DIR.is_dir():
        return bundles

    try:
        entries = list(MAC_CHROME_APPS_DIR.iterdir())
    except OSError:
        return bundles

    for entry in entries:
        if entry.suffix != ".app" or not entry.is_dir():
            continue
        plist_path = entry / "Contents" / "Info.plist"
        if not plist_path.is_file():
            continue
        try:
            with plist_path.open("rb") as f:
                info = plistlib.load(f)
        except Exception:
            continue

        app_id = info.get("CrAppModeShortcutID")
        if not app_id:
            continue

        bundles.setdefault(app_id, []).append(
            {
                "id": app_id,
                "name": info.get("CrAppModeShortcutName") or entry.stem,
                "startUrl": info.get("CrAppModeShortcutURL") or "",
                "profileDir": info.get("CrAppModeProfileDir") or "",
                "bundlePath": str(entry),
            }
        )
    return bundles


def find_windows_chrome_launcher() -> str:
    """Find chrome_proxy.exe (preferred) or chrome.exe on Windows."""
    if not IS_WINDOWS:
        return ""

    candidates = []

    # 1. Registry App Paths
    try:
        import winreg

        for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
            try:
                with winreg.OpenKey(
                    root, r"Software\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe"
                ) as key:
                    chrome_exe, _ = winreg.QueryValueEx(key, "")
                    if chrome_exe:
                        p = Path(chrome_exe)
                        candidates.append(p.parent / "chrome_proxy.exe")
                        candidates.append(p)
            except OSError:
                continue
    except ImportError:
        pass

    # 2. Standard install locations
    for env_var in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"):
        root_dir = os.environ.get(env_var)
        if not root_dir:
            continue
        app_dir = Path(root_dir) / "Google" / "Chrome" / "Application"
        candidates.append(app_dir / "chrome_proxy.exe")
        candidates.append(app_dir / "chrome.exe")

    for cand in candidates:
        if cand.is_file():
            return str(cand)
    return ""


def find_icon_data_url(profile_path: Path, app_id: str) -> str:
    candidate_dirs = [
        profile_path / "Web Applications" / "Manifest Resources" / app_id / "Icons",
        profile_path / "Web Applications" / "Manifest Resources" / app_id / "Icons Maskable",
        profile_path / "Web Applications" / f"_crx_{app_id}",
    ]

    best_file = None
    best_score = 999999

    for directory in candidate_dirs:
        if not directory.is_dir():
            continue
        try:
            files = list(directory.iterdir())
        except OSError:
            continue
        for f in files:
            if f.suffix.lower() != ".png" or not f.is_file():
                continue
            try:
                size_px = int(f.stem)
            except ValueError:
                size_px = 64
            # Prefer 96px/64px/128px to keep icons crisp yet compact for Native Messaging
            score = abs(size_px - 96) + (200 if size_px < 48 else 0) + (150 if size_px > 256 else 0)
            if score < best_score:
                best_score = score
                best_file = f
        if best_file is not None:
            break

    if best_file is None:
        return ""

    try:
        raw = best_file.read_bytes()
        if len(raw) > 128 * 1024:
            return ""
        b64 = base64.b64encode(raw).decode("ascii")
        return f"data:image/png;base64,{b64}"
    except OSError:
        return ""


# ---------------------------------------------------------------------------
# Chrome Profile Discovery
# ---------------------------------------------------------------------------
def list_profiles(errors: list = None):
    local_state_path = CHROME_USER_DATA / "Local State"
    info_cache = {}
    last_used = ""

    if local_state_path.is_file():
        try:
            data = json.loads(local_state_path.read_text(encoding="utf-8"))
            prof_section = data.get("profile", {})
            last_used = prof_section.get("last_used") or ""
            info_cache = prof_section.get("info_cache", {}) or {}
        except Exception as exc:
            if errors is not None:
                errors.append(f"local_state: {exc}")

    discovered = {}
    # 1. From Local State info_cache
    for dir_name, meta in info_cache.items():
        pdir = CHROME_USER_DATA / dir_name
        if pdir.is_dir():
            display = meta.get("name") or meta.get("gaia_name") or dir_name
            discovered[dir_name] = display

    # 2. Direct filesystem scan (handles transient Local State read issues or uncached profiles)
    if CHROME_USER_DATA.is_dir():
        try:
            for entry in CHROME_USER_DATA.iterdir():
                if not entry.is_dir():
                    continue
                name = entry.name
                if name == "Default" or name.startswith("Profile "):
                    if (entry / "Sync Data" / "LevelDB").is_dir() or (entry / "Preferences").is_file():
                        discovered.setdefault(name, name)
        except OSError as exc:
            if errors is not None:
                errors.append(f"scan_user_data: {exc}")

    profiles = [
        {
            "dir": dir_name,
            "name": display,
            "isDefault": dir_name == last_used,
        }
        for dir_name, display in discovered.items()
    ]
    profiles.sort(key=lambda p: (not p["isDefault"], p["dir"]))
    return profiles, last_used


def build_apps_response(requested_profile: str = "", explicit: bool = False):
    errors = []
    profiles, last_used = list_profiles(errors)
    profile_dir = requested_profile or last_used or (profiles[0]["dir"] if profiles else "Default")
    profile_path = CHROME_USER_DATA / profile_dir

    if not profile_path.is_dir() and profiles:
        profile_dir = profiles[0]["dir"]
        profile_path = CHROME_USER_DATA / profile_dir

    bundles_by_id = scan_macos_bundles()
    win_launcher = find_windows_chrome_launcher() if IS_WINDOWS else ""
    raw_records = read_web_app_records(profile_path / "Sync Data" / "LevelDB", errors)

    # If the chosen profile (e.g. empty `Default`) has 0 web apps and the user
    # did not explicitly choose it from the dropdown, automatically pick the
    # profile with the most web apps.
    if not explicit and len(raw_records) == 0 and len(profiles) > 0:
        best_dir = profile_dir
        best_path = profile_path
        best_records = raw_records
        for prof in profiles:
            cand_dir = prof["dir"]
            if cand_dir == profile_dir:
                continue
            cand_path = CHROME_USER_DATA / cand_dir
            cand_records = read_web_app_records(cand_path / "Sync Data" / "LevelDB")
            if len(cand_records) > len(best_records):
                best_dir = cand_dir
                best_path = cand_path
                best_records = cand_records
        profile_dir = best_dir
        profile_path = best_path
        raw_records = best_records

    apps_by_id = {}
    for app_id, raw_proto in raw_records.items():
        parsed = parse_web_app_proto(app_id, raw_proto)
        if not parsed:
            continue

        # Attach macOS .app bundle if present for this profile
        matched_bundle = None
        for b in bundles_by_id.get(app_id, []):
            if not b["profileDir"] or b["profileDir"] == profile_dir:
                matched_bundle = b
                break
        if matched_bundle:
            parsed["bundlePath"] = matched_bundle["bundlePath"]
            parsed["installed"] = True
        else:
            parsed["bundlePath"] = ""

        parsed["canLaunch"] = bool(parsed["bundlePath"] or (IS_WINDOWS and parsed["installed"] and win_launcher))
        parsed["iconDataUrl"] = ""
        apps_by_id[app_id] = parsed

    permission_denied = IS_MACOS and any(
        "Operation not permitted" in e or "Permission denied" in e for e in errors
    )

    # Also include any macOS .app bundle for this profile that wasn't in LevelDB yet
    for app_id, bundle_list in bundles_by_id.items():
        if app_id in apps_by_id:
            continue
        for b in bundle_list:
            if not b["profileDir"] or b["profileDir"] == profile_dir:
                apps_by_id[app_id] = {
                    "id": app_id,
                    "name": b["name"],
                    "startUrl": b["startUrl"],
                    "installed": True,
                    "installState": 1,
                    "bundlePath": b["bundlePath"],
                    "canLaunch": True,
                    "iconDataUrl": "",
                }
                break

    apps = sorted(apps_by_id.values(), key=lambda a: (a["name"].lower(), a["id"]))

    # Inline icons up to a safe 600KB budget (Chrome Native Messaging limit is 1MB);
    # remaining icons are lazy-loaded via `getIcons` in batches.
    icon_budget = 600 * 1024
    used_bytes = 0
    for app in apps:
        data_url = find_icon_data_url(profile_path, app["id"])
        if data_url and used_bytes + len(data_url) <= icon_budget:
            app["iconDataUrl"] = data_url
            used_bytes += len(data_url)

    return {
        "ok": True,
        "platform": sys.platform,
        "permissionDenied": permission_denied,
        "profile": profile_dir,
        "profiles": profiles,
        "apps": apps,
        "debug": {
            "platform": sys.platform,
            "python": sys.version.split()[0],
            "profilePath": str(profile_path),
            "rawRecords": len(raw_records),
            "bundles": sum(len(v) for v in bundles_by_id.values()),
            "winLauncher": win_launcher,
            "installed": sum(1 for a in apps if a["installed"]),
            "uninstalled": sum(1 for a in apps if not a["installed"]),
            "errors": errors[:5],
        },
    }


def get_icons_batch(requested_profile: str, app_ids: list):
    profiles, last_used = list_profiles()
    profile_dir = requested_profile or last_used or (profiles[0]["dir"] if profiles else "Default")
    profile_path = CHROME_USER_DATA / profile_dir

    icons = {}
    budget = 700 * 1024
    used = 0
    for app_id in app_ids:
        if not isinstance(app_id, str) or not app_id:
            continue
        data_url = find_icon_data_url(profile_path, app_id)
        if data_url and used + len(data_url) <= budget:
            icons[app_id] = data_url
            used += len(data_url)
    return {"ok": True, "icons": icons}


def launch_macos_bundle(bundle_path: str):
    try:
        resolved = Path(bundle_path).resolve()
        apps_root = MAC_CHROME_APPS_DIR.resolve()
        if not str(resolved).startswith(str(apps_root) + os.sep) or resolved.suffix != ".app":
            return {"ok": False, "error": "invalid bundle path"}
        subprocess.Popen(
            ["open", "-a", str(resolved)],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            close_fds=True,
        )
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def launch_windows_app(app_id: str, requested_profile: str = ""):
    if not SAFE_APP_ID_RE.match(app_id or ""):
        return {"ok": False, "error": "invalid app id"}

    launcher = find_windows_chrome_launcher()
    if not launcher:
        return {"ok": False, "error": "chrome launcher not found"}

    profiles, last_used = list_profiles()
    valid_dirs = {p["dir"] for p in profiles}
    profile_dir = requested_profile if requested_profile in valid_dirs else (last_used or "Default")
    if not (CHROME_USER_DATA / profile_dir).is_dir():
        profile_dir = "Default"

    try:
        creationflags = (
            getattr(subprocess, "DETACHED_PROCESS", 0)
            | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        )
        subprocess.Popen(
            [launcher, f"--profile-directory={profile_dir}", f"--app-id={app_id}"],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            close_fds=True,
            creationflags=creationflags,
        )
        return {"ok": True}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def launch_app(msg: dict):
    if IS_MACOS:
        return launch_macos_bundle(msg.get("bundlePath") or "")
    if IS_WINDOWS:
        return launch_windows_app(msg.get("appId") or "", msg.get("profile") or "")
    return {"ok": False, "error": f"unsupported platform: {sys.platform}"}


# ---------------------------------------------------------------------------
# Chrome Native Messaging I/O Loop
# ---------------------------------------------------------------------------
def read_message():
    raw_len = sys.stdin.buffer.read(4)
    if len(raw_len) < 4:
        return None
    msg_len = struct.unpack("<I", raw_len)[0]
    if msg_len == 0 or msg_len > 10 * 1024 * 1024:
        return None
    raw_msg = sys.stdin.buffer.read(msg_len)
    if len(raw_msg) < msg_len:
        return None
    return json.loads(raw_msg.decode("utf-8"))


def send_message(obj):
    encoded = json.dumps(obj, ensure_ascii=False).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("<I", len(encoded)))
    sys.stdout.buffer.write(encoded)
    sys.stdout.buffer.flush()


def run_diagnostics(requested_profile: str = ""):
    profiles, last_used = list_profiles()
    profile_dir = requested_profile or last_used
    profile_path = CHROME_USER_DATA / profile_dir
    leveldb_dir = profile_path / "Sync Data" / "LevelDB"

    ldb_files = []
    log_files = []
    if leveldb_dir.is_dir():
        for entry in leveldb_dir.iterdir():
            if entry.suffix.lower() in (".ldb", ".sst"):
                ldb_files.append(entry)
            elif entry.suffix.lower() == ".log":
                log_files.append(entry)

    comp_types = {}
    key_prefixes = set()
    decode_errors = []

    for p in ldb_files:
        try:
            raw = p.read_bytes()
            if len(raw) < 48:
                continue
            footer = raw[-48:]
            if struct.unpack_from("<Q", footer, 40)[0] != LEVELDB_TABLE_MAGIC:
                continue
            _, pos = _read_varint(footer, 0)
            _, pos = _read_varint(footer, pos)
            idx_off, pos = _read_varint(footer, pos)
            idx_sz, _ = _read_varint(footer, pos)
            idx_comp = raw[idx_off + idx_sz]
            comp_types[f"idx:{idx_comp}"] = comp_types.get(f"idx:{idx_comp}", 0) + 1
            idx_blk = _read_sstable_block(raw, idx_off, idx_sz)
            for _k, h in _iter_block_entries(idx_blk):
                bo, hp = _read_varint(h, 0)
                bs, _ = _read_varint(h, hp)
                dc = raw[bo + bs]
                comp_types[f"data:{dc}"] = comp_types.get(f"data:{dc}", 0) + 1
                dblk = _read_sstable_block(raw, bo, bs)
                for ik, _v in _iter_block_entries(dblk):
                    if len(ik) >= 8:
                        uk = ik[:-8]
                        prefix = uk[:20].decode("utf-8", errors="ignore")
                        if "-" in prefix:
                            parts = prefix.split("-")
                            key_prefixes.add("-".join(parts[:2]) + "-")
                        else:
                            key_prefixes.add(prefix[:12])
        except Exception as exc:
            decode_errors.append(f"{p.name}: {exc}")

    bundles = scan_macos_bundles()
    bundle_profiles = sorted({b["profileDir"] for bl in bundles.values() for b in bl})
    raw_records = read_web_app_records(leveldb_dir)

    with_bundle_fields = {"f8": {}, "f69": {}, "f71": {}, "count": 0}
    without_bundle_fields = {"f8": {}, "f69": {}, "f71": {}, "count": 0}
    for app_id, raw_proto in raw_records.items():
        f = _decode_proto_fields(raw_proto)
        p = parse_web_app_proto(app_id, raw_proto)
        if not p:
            continue
        bucket = with_bundle_fields if app_id in bundles else without_bundle_fields
        bucket["count"] += 1
        for key, fnum in (("f8", 8), ("f69", 69), ("f71", 71)):
            v = str(_first_int(f, fnum))
            bucket[key][v] = bucket[key].get(v, 0) + 1

    built = build_apps_response(profile_dir)
    built_installed = sum(1 for a in built["apps"] if a["installed"])
    built_uninstalled = sum(1 for a in built["apps"] if not a["installed"])

    diag = {
        "selectedProfile": profile_dir,
        "matchedWebAppKeys": len(raw_records),
        "macBundleCount": sum(len(v) for v in bundles.values()),
        "withBundle": with_bundle_fields,
        "withoutBundle": without_bundle_fields,
        "builtTotal": len(built["apps"]),
        "builtInstalled": built_installed,
        "builtUninstalled": built_uninstalled,
        "decodeErrors": decode_errors[:5],
    }
    print(json.dumps(diag, ensure_ascii=False, indent=2))


def main():
    # Support `--test` and `--diag` CLI flags
    if len(sys.argv) > 1 and sys.argv[1] == "--diag":
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8")
        profile = sys.argv[2] if len(sys.argv) > 2 else ""
        run_diagnostics(profile)
        return
    if len(sys.argv) > 1 and sys.argv[1] == "--test":
        if hasattr(sys.stdout, "reconfigure"):
            sys.stdout.reconfigure(encoding="utf-8")
        profile = sys.argv[2] if len(sys.argv) > 2 else ""
        res = build_apps_response(profile)
        for app in res["apps"]:
            app["iconDataUrl"] = f"<{len(app['iconDataUrl'])} bytes>" if app["iconDataUrl"] else ""
        print(json.dumps(res, ensure_ascii=False, indent=2))
        return

    if IS_WINDOWS:
        import msvcrt

        msvcrt.setmode(sys.stdin.fileno(), os.O_BINARY)
        msvcrt.setmode(sys.stdout.fileno(), os.O_BINARY)

    while True:
        msg = read_message()
        if msg is None:
            break
        action = msg.get("action")
        try:
            if action == "listApps":
                send_message(build_apps_response(msg.get("profile") or "", bool(msg.get("explicit"))))
            elif action == "getIcons":
                send_message(get_icons_batch(msg.get("profile") or "", msg.get("appIds") or []))
            elif action == "launchApp":
                send_message(launch_app(msg))
            elif action == "openPrivacySettings":
                if IS_MACOS:
                    subprocess.Popen(["open", "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"])
                send_message({"ok": True})
            elif action == "revealHostApp":
                if IS_MACOS:
                    host_app = Path(__file__).resolve().parent / "EnhancedChromeAppsHost.app"
                    if host_app.exists():
                        subprocess.Popen(["open", "-R", str(host_app)])
                elif IS_WINDOWS:
                    subprocess.Popen(["explorer", "/select,", str(Path(__file__).resolve())])
                send_message({"ok": True})
            elif action == "ping":
                send_message({"ok": True, "version": "2.1.0", "platform": sys.platform})
            else:
                send_message({"ok": False, "error": f"unknown action: {action}"})
        except Exception as exc:
            send_message({"ok": False, "error": str(exc)})


if __name__ == "__main__":
    main()
