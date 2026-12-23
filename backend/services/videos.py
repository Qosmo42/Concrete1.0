"""Lesson videos: link parsing, licences, file checks, subtitles. No network calls here: the
platform never fetches, copies or re-hosts videos from YouTube or Vimeo; they are played with the
official embedded player, and only files a teacher uploaded (and may distribute) can be downloaded."""
from __future__ import annotations

import re
from urllib.parse import parse_qs, urlsplit

YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
VIMEO_ID = re.compile(r"^\d{4,12}$")

# licence -> (label, may a platform-hosted copy be downloaded?)
LICENSES = {
    "youtube": ("Licence standard YouTube : lecture avec le lecteur officiel", False),
    "vimeo": ("Licence Vimeo de l’auteur : lecture avec le lecteur officiel", False),
    "own": ("Vidéo de l’enseignant (droits détenus)", True),
    "permission": ("Diffusion autorisée par l’auteur", True),
    "cc-by": ("Creative Commons BY", True),
    "cc-by-sa": ("Creative Commons BY-SA", True),
    "cc-by-nc": ("Creative Commons BY-NC (usage non commercial)", True),
    "cc-by-nc-sa": ("Creative Commons BY-NC-SA", True),
    "cc-by-nd": ("Creative Commons BY-ND (sans modification)", True),
    "public-domain": ("Domaine public", True),
}
LANGUAGES = {"fr": "Français", "ar": "العربية", "darija": "الدارجة", "en": "English"}
SOURCE_KINDS = {"youtube": "Chaîne YouTube", "vimeo": "Vimeo", "teacher": "Enseignant", "institution": "Institution / ministère"}


def parse_link(url: str) -> tuple[str | None, str | None]:
    """(provider, id) for a YouTube or Vimeo link, else (None, None). Only https, only these hosts."""
    try:
        u = urlsplit((url or "").strip())
    except ValueError:
        return None, None
    host = (u.hostname or "").lower()
    if u.scheme not in ("https", "http"):
        return None, None
    if host in ("youtu.be",):
        vid = u.path.strip("/").split("/")[0]
        return ("youtube", vid) if YT_ID.match(vid) else (None, None)
    if host in ("youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"):
        parts = [p for p in u.path.split("/") if p]
        vid = ""
        if parts[:1] == ["watch"]:
            vid = (parse_qs(u.query).get("v") or [""])[0]
        elif len(parts) >= 2 and parts[0] in ("embed", "shorts", "live", "v"):
            vid = parts[1]
        return ("youtube", vid) if YT_ID.match(vid) else (None, None)
    if host in ("vimeo.com", "www.vimeo.com", "player.vimeo.com"):
        parts = [p for p in u.path.split("/") if p]
        vid = next((p for p in parts if VIMEO_ID.match(p)), "")
        return ("vimeo", vid) if vid else (None, None)
    return None, None


def watch_url(provider: str, external_id: str) -> str:
    if provider == "youtube":
        return f"https://www.youtube.com/watch?v={external_id}"
    if provider == "vimeo":
        return f"https://vimeo.com/{external_id}"
    return ""


def safe_url(url: str) -> str:
    """An https/http link for display, or '' (no javascript:, data:, relative tricks)."""
    url = (url or "").strip()[:500]
    try:
        u = urlsplit(url)
    except ValueError:
        return ""
    return url if u.scheme in ("https", "http") and u.hostname else ""


def downloadable(video) -> bool:
    """Only an uploaded file, with a licence that allows sharing copies, and the uploader's consent."""
    return (video.provider == "file" and bool(video.file_name) and bool(video.allow_download)
            and LICENSES.get(video.license, ("", False))[1])


def sniff_video(head: bytes) -> str | None:
    """MP4 / MOV ('ftyp' box) or WebM (EBML header). Anything else is refused."""
    if len(head) >= 12 and head[4:8] == b"ftyp":
        return "mp4"
    if head[:4] == b"\x1a\x45\xdf\xa3":
        return "webm"
    return None


_SRT_TIME = re.compile(r"(\d{2}:\d{2}:\d{2}),(\d{3})")


def to_vtt(raw: bytes) -> str | None:
    """Accept WebVTT or SubRip (.srt, converted). Returns clean UTF-8 text, or None if unreadable."""
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = raw.decode("cp1252")
        except UnicodeDecodeError:
            return None
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if "<script" in text.lower():
        return None
    if text.lstrip().startswith("WEBVTT"):
        return text
    if "-->" not in text:
        return None
    return "WEBVTT\n\n" + _SRT_TIME.sub(r"\1.\2", text)


def fmt_duration(seconds: int | None) -> str:
    if not seconds:
        return ""
    h, rest = divmod(int(seconds), 3600)
    m, s = divmod(rest, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"
