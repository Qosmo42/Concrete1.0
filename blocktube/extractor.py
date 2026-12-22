from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Set
from urllib.parse import quote_plus

import requests
import yt_dlp

from .models import (
    AudioLanguageMode,
    AudioTrackOption,
    TopicCategory,
    YouTubeStreamInfo,
    YouTubeVideoDetail,
    YouTubeVideoItem,
)

DESKTOP_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

DEFAULT_HEADERS = {
    "User-Agent": DESKTOP_UA,
    "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8",
    "Cookie": "CONSENT=YES+cb; PREF=hl=ko&gl=KR",
}

_SESSION = requests.Session()
_SESSION.headers.update(DEFAULT_HEADERS)


def _http_get(url: str, timeout: float = 10.0) -> Optional[str]:
    try:
        resp = _SESSION.get(url, timeout=timeout)
        if 200 <= resp.status_code < 300:
            resp.encoding = "utf-8"
            return resp.text
    except Exception:
        pass
    return None


def _extract_json_after(source: str, marker: str) -> Optional[Dict[str, Any]]:
    idx = source.find(marker)
    if idx == -1:
        return None
    start = source.find("{", idx + len(marker))
    if start == -1:
        return None

    depth = 0
    in_string = False
    escaped = False
    for i in range(start, len(source)):
        ch = source[i]
        if in_string:
            if escaped:
                escaped = False
            elif ch == "\\":
                escaped = True
            elif ch == '"':
                in_string = False
        else:
            if ch == '"':
                in_string = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    try:
                        return json.loads(source[start : i + 1])
                    except Exception:
                        return None
    return None


def _extract_initial_data(html: str) -> Optional[Dict[str, Any]]:
    return (
        _extract_json_after(html, "var ytInitialData = ")
        or _extract_json_after(html, 'window["ytInitialData"] = ')
    )


def _read_text(obj: Optional[Dict[str, Any]]) -> str:
    if not isinstance(obj, dict):
        return ""
    simple = obj.get("simpleText")
    if isinstance(simple, str) and simple.strip():
        return simple.strip()
    runs = obj.get("runs")
    if isinstance(runs, list):
        return "".join(str(r.get("text", "")) for r in runs if isinstance(r, dict)).strip()
    return ""


def format_korean_view_count(raw: str) -> str:
    digits = re.sub(r"[^0-9]", "", raw or "")
    if not digits:
        return raw or ""
    n = int(digits)
    if n >= 100_000_000:
        return f"조회수 {n / 100_000_000:.1f}억회"
    if n >= 10_000:
        val = n / 10_000
        return f"조회수 {int(val)}만회" if val >= 10 else f"조회수 {val:.1f}만회"
    if n >= 1_000:
        return f"조회수 {n / 1_000:.1f}천회"
    return f"조회수 {n}회"


def format_duration_sec(sec: int) -> str:
    if sec <= 0:
        return ""
    h = sec // 3600
    m = (sec % 3600) // 60
    s = sec % 60
    if h > 0:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m}:{s:02d}"


def _format_elapsed_from_iso(raw_date: str) -> str:
    date_part = (raw_date or "")[:10]
    try:
        dt = datetime.strptime(date_part, "%Y-%m-%d").replace(tzinfo=timezone.utc)
        seconds = max(0, int((datetime.now(timezone.utc) - dt).total_seconds()))
        if seconds < 60:
            return "방금 전"
        if seconds < 3600:
            return f"{seconds // 60}분 전"
        if seconds < 86400:
            return f"{seconds // 3600}시간 전"
        if seconds < 86400 * 7:
            return f"{seconds // 86400}일 전"
        if seconds < 86400 * 30:
            return f"{seconds // (86400 * 7)}주 전"
        if seconds < 86400 * 365:
            return f"{seconds // (86400 * 30)}개월 전"
        return f"{seconds // (86400 * 365)}년 전"
    except Exception:
        return ""


def _normalize_view_text(raw: str) -> str:
    s = (raw or "").strip()
    if not s:
        return ""
    if s.startswith("조회수"):
        return s
    if any(ch.isdigit() for ch in s):
        return f"조회수 {s}" if s.endswith("회") else f"조회수 {s}회"
    return s


def estimate_upload_date(published_text: str) -> str:
    s = (published_text or "").strip()
    if not s:
        return ""
    # 이미 YYYY-MM-DD 또는 YYYY.MM.DD 또는 YYYY. M. D. 형식이면 정규화
    iso_m = re.search(r"(\d{4})\s*[.-]\s*(\d{1,2})\s*[.-]\s*(\d{1,2})", s)
    if iso_m:
        return f"{iso_m.group(1)}.{int(iso_m.group(2)):02d}.{int(iso_m.group(3)):02d}"

    now = datetime.now()
    low = s.lower()
    if "방금" in s or "오늘" in s or "just now" in low or "today" in low:
        return now.strftime("%Y.%m.%d")
    if "어제" in s or "yesterday" in low:
        return (now - timedelta(days=1)).strftime("%Y.%m.%d")

    num_m = re.search(r"(\d+)", s)
    if not num_m:
        return ""
    n = int(num_m.group(1))
    if "초 전" in s or "분 전" in s or "second" in low or "minute" in low:
        dt = now
    elif "시간 전" in s or "hour" in low:
        dt = now - timedelta(hours=n)
    elif "일 전" in s or "day" in low:
        dt = now - timedelta(days=n)
    elif "주 전" in s or "week" in low:
        dt = now - timedelta(weeks=n)
    elif "개월 전" in s or "month" in low:
        dt = now - timedelta(days=30 * n)
    elif "년 전" in s or "year" in low:
        dt = now - timedelta(days=365 * n)
    else:
        return ""
    return dt.strftime("%Y.%m.%d")


_estimate_upload_date = estimate_upload_date


def _parse_video_renderer(obj: Dict[str, Any]) -> Optional[YouTubeVideoItem]:
    video_id = str(obj.get("videoId", "")).strip()
    if len(video_id) != 11:
        return None

    title = _read_text(obj.get("title"))
    if not title:
        return None

    channel = (
        _read_text(obj.get("ownerText"))
        or _read_text(obj.get("longBylineText"))
        or _read_text(obj.get("shortBylineText"))
        or "YouTube"
    )
    raw_views = (
        _read_text(obj.get("shortViewCountText"))
        or _read_text(obj.get("viewCountText"))
    )
    views = _normalize_view_text(raw_views)
    published = _read_text(obj.get("publishedTimeText"))
    upload_date = estimate_upload_date(published)
    duration = _read_text(obj.get("lengthText"))

    avatar_url = ""
    try:
        thumbs = (
            obj.get("channelThumbnailSupportedRenderers", {})
            .get("channelThumbnailWithLinkRenderer", {})
            .get("thumbnail", {})
            .get("thumbnails", [])
        )
        if thumbs:
            avatar_url = str(thumbs[0].get("url", ""))
    except Exception:
        pass

    return YouTubeVideoItem(
        video_id=video_id,
        title=title,
        channel_name=channel,
        view_count_text=views,
        published_time_text=published,
        duration_text=duration,
        channel_avatar_url=avatar_url,
        upload_date_text=upload_date,
    )


def _collect_video_renderers(
    node: Any,
    out: List[YouTubeVideoItem],
    seen_ids: Set[str],
    max_count: int = 32,
) -> None:
    if node is None or len(out) >= max_count:
        return
    if isinstance(node, dict):
        v_obj = (
            node.get("videoRenderer")
            or node.get("compactVideoRenderer")
            or node.get("gridVideoRenderer")
        )
        if isinstance(v_obj, dict):
            item = _parse_video_renderer(v_obj)
            if item and item.video_id not in seen_ids:
                seen_ids.add(item.video_id)
                out.append(item)
        for k, v in node.items():
            if len(out) >= max_count:
                break
            if k in ("videoRenderer", "compactVideoRenderer", "gridVideoRenderer"):
                continue
            _collect_video_renderers(v, out, seen_ids, max_count)
    elif isinstance(node, list):
        for el in node:
            if len(out) >= max_count:
                break
            _collect_video_renderers(el, out, seen_ids, max_count)


class YouTubeExtractor:
    """Android YouTubeExtractor.kt와 동일한 기능을 macOS Python으로 구현."""

    @staticmethod
    def fetch_search_videos(
        query: str,
        sort_param: Optional[str] = None,
        max_count: int = 28,
    ) -> List[YouTubeVideoItem]:
        encoded = quote_plus(query.strip())
        if sort_param:
            url = f"https://www.youtube.com/results?search_query={encoded}&sp={sort_param}&hl=ko&gl=KR"
        else:
            url = f"https://www.youtube.com/results?search_query={encoded}&hl=ko&gl=KR"

        html = _http_get(url)
        if not html:
            return []
        data = _extract_initial_data(html)
        if not data:
            return []

        items: List[YouTubeVideoItem] = []
        seen: Set[str] = set()
        _collect_video_renderers(data, items, seen, max_count=max_count)
        return items

    @staticmethod
    def fetch_trending_videos(max_count: int = 28) -> List[YouTubeVideoItem]:
        html = _http_get("https://www.youtube.com/feed/trending?hl=ko&gl=KR")
        if html:
            data = _extract_initial_data(html)
            if data:
                items: List[YouTubeVideoItem] = []
                seen: Set[str] = set()
                _collect_video_renderers(data, items, seen, max_count=max_count)
                if items:
                    return items
        return YouTubeExtractor.fetch_search_videos(
            TopicCategory.TRENDING.query_keyword,
            TopicCategory.TRENDING.sort_filter_param,
            max_count=max_count,
        )

    @staticmethod
    def fetch_topic_videos(topic: TopicCategory) -> List[YouTubeVideoItem]:
        if topic == TopicCategory.TRENDING:
            return YouTubeExtractor.fetch_trending_videos()
        return YouTubeExtractor.fetch_search_videos(topic.query_keyword, topic.sort_filter_param)

    @staticmethod
    def fetch_video_detail(video_id: str) -> Optional[YouTubeVideoDetail]:
        url = f"https://www.youtube.com/watch?v={video_id}&hl=ko&gl=KR"
        html = _http_get(url)
        if not html:
            return None

        player_json = _extract_json_after(html, "var ytInitialPlayerResponse = ") or {}
        initial_data = _extract_initial_data(html)

        video_details = player_json.get("videoDetails", {}) if isinstance(player_json, dict) else {}
        microformat = (
            player_json.get("microformat", {}).get("playerMicroformatRenderer", {})
            if isinstance(player_json, dict)
            else {}
        )

        title = str(video_details.get("title", ""))
        channel_name = str(video_details.get("author", ""))
        raw_views = str(video_details.get("viewCount", ""))
        formatted_views = format_korean_view_count(raw_views)
        raw_publish = str(microformat.get("publishDate", ""))
        publish_date = raw_publish[:10].replace("-", ".") if raw_publish else ""
        elapsed = _format_elapsed_from_iso(raw_publish)
        description = str(video_details.get("shortDescription", ""))

        related: List[YouTubeVideoItem] = []
        seen: Set[str] = {video_id}
        if initial_data:
            _collect_video_renderers(initial_data, related, seen, max_count=18)

        # 최신 유튜브 watch 페이지가 lockupViewModel만 내려줄 경우 제목 기반 관련 영상으로 자동 보완
        if len(related) < 6 and title:
            fallback_query = f"{channel_name} {title[:24]}".strip()
            for item in YouTubeExtractor.fetch_search_videos(fallback_query, max_count=16):
                if item.video_id not in seen:
                    seen.add(item.video_id)
                    related.append(item)
                if len(related) >= 16:
                    break

        return YouTubeVideoDetail(
            video_id=video_id,
            title=title,
            channel_name=channel_name,
            view_count_text=formatted_views,
            published_time_text=publish_date,
            description=description,
            related_videos=related,
            elapsed_time_text=elapsed,
        )

    @staticmethod
    def fetch_playable_stream(
        video_id: str,
        max_height_px: int = 720,
        audio_language_mode: AudioLanguageMode = AudioLanguageMode.ORIGINAL,
        audio_only: bool = False,
    ) -> Optional[YouTubeStreamInfo]:
        """yt-dlp로 광고 없는 순수 스트림 URL(HLS / MP4 / 분리 DASH + 다국어 오디오)을 추출합니다."""
        url = f"https://www.youtube.com/watch?v={video_id}"
        ydl_opts = {
            "quiet": True,
            "no_warnings": True,
            "skip_download": True,
            "noplaylist": True,
            "extract_flat": False,
        }

        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=False)
        except Exception:
            return None

        if not isinstance(info, dict):
            return None

        formats = info.get("formats") or []
        duration_sec = int(info.get("duration") or 0)

        # 1) 오디오 전용 트랙 목록 정리 (MP4/M4A AAC 우선 — macOS AVFoundation 네이티브 호환)
        audio_tracks = _build_audio_tracks(formats)
        chosen_audio = _pick_preferred_audio(audio_tracks, audio_language_mode)

        if audio_only and chosen_audio:
            return YouTubeStreamInfo(
                video_id=video_id,
                video_url=None,
                audio_url=chosen_audio.url,
                hls_url=None,
                is_muxed=False,
                quality_label="오디오 전용 · AAC",
                available_audio_tracks=audio_tracks,
                selected_audio_track_label=chosen_audio.label,
                duration_sec=duration_sec,
            )

        # 2) HLS 매니페스트(m3u8) 중 max_height_px 이하 최고 화질 (AVFoundation에서 가장 안정적이고 100% 시크 가능)
        hls_candidates = [
            f
            for f in formats
            if f.get("url")
            and str(f.get("protocol", "")).startswith("m3u8")
            and (f.get("vcodec") not in (None, "none"))
            and (f.get("acodec") not in (None, "none"))
        ]

        # 3) 통합(muxed) MP4 (H.264 + AAC)
        muxed_candidates = [
            f
            for f in formats
            if f.get("url")
            and f.get("ext") == "mp4"
            and f.get("protocol") in ("https", "http")
            and (f.get("vcodec") not in (None, "none"))
            and (f.get("acodec") not in (None, "none"))
        ]

        # 4) 분리(DASH) H.264 MP4 비디오 전용 스트림
        avc_video_only = [
            f
            for f in formats
            if f.get("url")
            and f.get("ext") == "mp4"
            and f.get("protocol") in ("https", "http")
            and str(f.get("vcodec", "")).startswith("avc1")
            and f.get("acodec") in (None, "none")
        ]

        def pick_best_by_height(cands: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
            if not cands:
                return None
            within = [c for c in cands if 0 < int(c.get("height") or 0) <= max_height_px]
            if within:
                return max(
                    within,
                    key=lambda c: (int(c.get("height") or 0), float(c.get("tbr") or 0)),
                )
            return min(
                cands,
                key=lambda c: abs(int(c.get("height") or 0) - max_height_px),
            )

        best_avc = pick_best_by_height(avc_video_only)
        best_hls = pick_best_by_height(hls_candidates)
        best_muxed = pick_best_by_height(muxed_candidates)

        # 다국어 오디오 트랙이 여러 개이고 사용자가 특정 언어를 원하거나,
        # 고화질(720p/1080p) 분리 DASH(H.264 + AAC)가 있으면 우선 사용!
        if best_hls and len(audio_tracks) <= 1:
            h = int(best_hls.get("height") or 0)
            return YouTubeStreamInfo(
                video_id=video_id,
                video_url=best_hls["url"],
                audio_url=chosen_audio.url if chosen_audio else None,
                hls_url=best_hls["url"],
                is_muxed=True,
                quality_label=f"{h}p · HLS" if h else "HLS · 자동",
                available_audio_tracks=audio_tracks,
                selected_audio_track_label=chosen_audio.label if chosen_audio else "원어",
                duration_sec=duration_sec,
            )

        if best_avc and chosen_audio:
            h = int(best_avc.get("height") or 0)
            return YouTubeStreamInfo(
                video_id=video_id,
                video_url=best_avc["url"],
                audio_url=chosen_audio.url,
                hls_url=best_hls["url"] if best_hls else None,
                fallback_muxed_url=best_muxed["url"] if best_muxed else None,
                is_muxed=False,
                quality_label=f"{h}p · H.264" if h else "H.264",
                available_audio_tracks=audio_tracks,
                selected_audio_track_label=chosen_audio.label,
                duration_sec=duration_sec,
            )

        if best_hls:
            h = int(best_hls.get("height") or 0)
            return YouTubeStreamInfo(
                video_id=video_id,
                video_url=best_hls["url"],
                audio_url=chosen_audio.url if chosen_audio else None,
                hls_url=best_hls["url"],
                is_muxed=True,
                quality_label=f"{h}p · HLS" if h else "HLS · 자동",
                available_audio_tracks=audio_tracks,
                selected_audio_track_label=chosen_audio.label if chosen_audio else "원어",
                duration_sec=duration_sec,
            )

        if best_muxed:
            h = int(best_muxed.get("height") or 0)
            return YouTubeStreamInfo(
                video_id=video_id,
                video_url=best_muxed["url"],
                audio_url=chosen_audio.url if chosen_audio else None,
                hls_url=None,
                is_muxed=True,
                quality_label=f"{h}p · MP4" if h else "MP4",
                available_audio_tracks=audio_tracks,
                selected_audio_track_label=chosen_audio.label if chosen_audio else "원어",
                duration_sec=duration_sec,
            )

        # 최후 폴백: yt-dlp 기본 url
        direct_url = info.get("url")
        if direct_url:
            return YouTubeStreamInfo(
                video_id=video_id,
                video_url=direct_url,
                audio_url=chosen_audio.url if chosen_audio else None,
                is_muxed=True,
                quality_label="자동",
                available_audio_tracks=audio_tracks,
                selected_audio_track_label=chosen_audio.label if chosen_audio else "원어",
                duration_sec=duration_sec,
            )
        return None


_LANG_MAP = {
    "ko": "한국어",
    "en": "영어",
    "ja": "일본어",
    "zh": "중국어",
    "es": "스페인어",
    "fr": "프랑스어",
    "de": "독일어",
}


def _build_audio_tracks(formats: List[Dict[str, Any]]) -> List[AudioTrackOption]:
    audio_only = [
        f
        for f in formats
        if f.get("url")
        and f.get("protocol") in ("https", "http")
        and f.get("vcodec") in (None, "none")
        and f.get("acodec") not in (None, "none")
    ]
    if not audio_only:
        return []

    mp4_pref = [
        f
        for f in audio_only
        if f.get("ext") in ("m4a", "mp4") or "mp4a" in str(f.get("acodec", ""))
    ]
    pool = mp4_pref or audio_only

    grouped: Dict[str, List[Dict[str, Any]]] = {}
    for f in pool:
        lang = str(f.get("language") or "").split("-")[0].lower()
        note = str(f.get("format_note") or "").lower()
        is_dub = "dub" in note or "auto-dubbed" in note
        is_orig = "original" in note or (not is_dub and (lang == "" or len(pool) == 1))
        key = f"{lang}|{'orig' if is_orig else ('dub' if is_dub else 'std')}"
        grouped.setdefault(key, []).append(f)

    tracks: List[AudioTrackOption] = []
    for key, group in grouped.items():
        best = max(group, key=lambda f: float(f.get("abr") or f.get("tbr") or 0))
        lang_code = key.split("|")[0]
        kind = key.split("|")[1]
        is_orig = kind == "orig" or len(grouped) == 1
        lang_display = _LANG_MAP.get(lang_code, lang_code.upper() if lang_code else "원어")
        if is_orig and lang_code:
            label = f"원어({lang_display})"
        elif is_orig:
            label = "원어"
        elif kind == "dub":
            label = f"{lang_display}(더빙)"
        else:
            label = lang_display

        tracks.append(
            AudioTrackOption(
                id=key,
                label=label,
                language_code=lang_code,
                is_original=is_orig,
                url=best["url"],
            )
        )

    tracks.sort(key=lambda t: (not t.is_original, t.language_code != "ko", t.label))
    return tracks


def _pick_preferred_audio(
    tracks: List[AudioTrackOption],
    mode: AudioLanguageMode,
) -> Optional[AudioTrackOption]:
    if not tracks:
        return None
    if mode == AudioLanguageMode.ORIGINAL:
        for t in tracks:
            if t.is_original:
                return t
        for t in tracks:
            if "더빙" not in t.label:
                return t
        return tracks[0]
    if mode == AudioLanguageMode.KOREAN:
        for t in tracks:
            if t.language_code == "ko":
                return t
        return tracks[0]
    if mode == AudioLanguageMode.ENGLISH:
        for t in tracks:
            if t.language_code == "en":
                return t
        return tracks[0]
    return tracks[0]
