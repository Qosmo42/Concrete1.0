"""BlockTube 무광고 웹 스트림 백엔드 — 초고속 206 Partial Content 듀얼(비디오+오디오) 스트리밍 프록시."""
from __future__ import annotations

import json
import socket
import sys
import threading
import time
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Dict, Optional, Tuple
from urllib.parse import parse_qs, urlparse

import requests
import yt_dlp

DOCS_DIR = Path(__file__).resolve().parent / "docs"

_STREAM_CACHE: Dict[str, Tuple[float, dict]] = {}
_GLOBAL_LOCK = threading.Lock()
_CACHE_TTL_SEC = 1800

_HTTP_SESSION = requests.Session()
_HTTP_SESSION.headers.update({
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    )
})


def extract_web_playable_stream(video_id: str, max_height: int = 720) -> Optional[dict]:
    """YouTube 순수 스트림 추출 (H.264 MP4 비디오 + AAC M4A 오디오 — 다운로드 없이 즉시 206 스트리밍)."""
    now = time.time()
    with _GLOBAL_LOCK:
        cached = _STREAM_CACHE.get(video_id)
        if cached and (now - cached[0]) < _CACHE_TTL_SEC:
            return cached[1]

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

    # 1) 통합 MP4 (있으면 단일 스트림)
    muxed_mp4 = [
        f
        for f in formats
        if f.get("url")
        and f.get("protocol") in ("https", "http")
        and f.get("ext") == "mp4"
        and f.get("vcodec") not in (None, "none")
        and f.get("acodec") not in (None, "none")
    ]
    within_m = [f for f in muxed_mp4 if 0 < int(f.get("height") or 0) <= max_height]
    best_muxed = (
        max(within_m, key=lambda f: (int(f.get("height") or 0), float(f.get("tbr") or 0)))
        if within_m
        else (max(muxed_mp4, key=lambda f: int(f.get("height") or 0)) if muxed_mp4 else None)
    )

    # 2) 분리 DASH H.264 MP4 비디오 (iOS/macOS Safari & Chrome 100% 네이티브 디코딩)
    avc_video = [
        f
        for f in formats
        if f.get("url")
        and f.get("protocol") in ("https", "http")
        and f.get("ext") == "mp4"
        and str(f.get("vcodec", "")).startswith("avc1")
        and f.get("acodec") in (None, "none")
    ]
    within_v = [f for f in avc_video if 0 < int(f.get("height") or 0) <= max_height]
    best_dash_v = (
        max(within_v, key=lambda f: (int(f.get("height") or 0), float(f.get("tbr") or 0)))
        if within_v
        else (min(avc_video, key=lambda f: abs(int(f.get("height") or 0) - max_height)) if avc_video else None)
    )

    # 3) 오디오 전용 AAC (m4a / mp4)
    audio_only = [
        f
        for f in formats
        if f.get("url")
        and f.get("protocol") in ("https", "http")
        and f.get("vcodec") in (None, "none")
        and f.get("acodec") not in (None, "none")
    ]
    aac_audio = [
        f for f in audio_only if f.get("ext") in ("m4a", "mp4") or "mp4a" in str(f.get("acodec", ""))
    ]
    audio_pool = aac_audio or audio_only
    best_audio = max(audio_pool, key=lambda f: float(f.get("abr") or f.get("tbr") or 0)) if audio_pool else None

    if not best_muxed and not best_dash_v and not best_audio:
        return None

    chosen_v = best_muxed or best_dash_v
    h = int(chosen_v.get("height") or 0) if chosen_v else 0
    result = {
        "videoId": video_id,
        "muxed_url": best_muxed["url"] if best_muxed else None,
        "dash_video_url": best_dash_v["url"] if best_dash_v else None,
        "audio_url": best_audio["url"] if best_audio else None,
        "audio_mime": "audio/mp4" if (best_audio and best_audio.get("ext") in ("m4a", "mp4")) else "audio/webm",
        "quality": f"{h}p · H.264" if h else "MP4",
        "duration": int(info.get("duration") or 0),
    }

    with _GLOBAL_LOCK:
        if len(_STREAM_CACHE) > 200:
            _STREAM_CACHE.clear()
        _STREAM_CACHE[video_id] = (now, result)
    return result


class BlockTubeWebHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(DOCS_DIR), **kwargs)

    def log_message(self, format: str, *args) -> None:
        pass

    def _add_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Range, Origin, Accept, Content-Type")
        self.send_header("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges")

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self._add_cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self) -> None:
        self._handle_request(head_only=True)

    def do_GET(self) -> None:
        self._handle_request(head_only=False)

    def _handle_request(self, head_only: bool) -> None:
        parsed = urlparse(self.path)

        if parsed.path == "/api/health":
            self._send_json({"ok": True, "mode": "adfree-dual-206"}, head_only=head_only)
            return

        if parsed.path == "/api/stream":
            qs = parse_qs(parsed.query)
            video_id = (qs.get("v") or [""])[0].strip()
            max_h = int((qs.get("h") or ["720"])[0] or "720")
            if len(video_id) != 11:
                self._send_json({"error": "invalid videoId"}, HTTPStatus.BAD_REQUEST, head_only=head_only)
                return

            info = extract_web_playable_stream(video_id, max_height=max_h)
            if not info:
                self._send_json({"error": "stream unavailable"}, HTTPStatus.BAD_GATEWAY, head_only=head_only)
                return

            is_muxed = bool(info.get("muxed_url"))
            video_path = (
                f"/api/media?v={video_id}&kind=muxed"
                if is_muxed
                else (f"/api/media?v={video_id}&kind=dash_video" if info.get("dash_video_url") else None)
            )
            audio_path = f"/api/media?v={video_id}&kind=audio" if info.get("audio_url") else None

            self._send_json({
                "videoId": video_id,
                "isMuxed": is_muxed,
                "hasVideo": bool(video_path),
                "hasAudio": bool(audio_path),
                "qualityLabel": info.get("quality", "720p · H.264"),
                "durationSec": info.get("duration", 0),
                "videoPath": video_path,
                "audioPath": audio_path,
            }, head_only=head_only)
            return

        if parsed.path == "/api/media":
            qs = parse_qs(parsed.query)
            video_id = (qs.get("v") or [""])[0].strip()
            kind = (qs.get("kind") or ["dash_video"])[0].strip()
            if len(video_id) != 11:
                self.send_error(HTTPStatus.BAD_REQUEST, "Invalid videoId")
                return

            info = extract_web_playable_stream(video_id)
            if not info:
                self.send_error(HTTPStatus.BAD_GATEWAY, "Stream unavailable")
                return

            if kind == "audio":
                target_url = info.get("audio_url")
                default_mime = info.get("audio_mime", "audio/mp4")
            elif kind == "muxed":
                target_url = info.get("muxed_url")
                default_mime = "video/mp4"
            else:
                target_url = info.get("dash_video_url") or info.get("muxed_url")
                default_mime = "video/mp4"

            if not target_url:
                self.send_error(HTTPStatus.NOT_FOUND, "Track unavailable")
                return

            self._proxy_remote_range(target_url, default_mime, head_only=head_only)
            return

        if head_only:
            super().do_HEAD()
        else:
            super().do_GET()

    def _proxy_remote_range(self, upstream_url: str, default_mime: str, head_only: bool = False) -> None:
        req_headers = {}
        range_hdr = self.headers.get("Range")
        if range_hdr:
            req_headers["Range"] = range_hdr

        try:
            method = "HEAD" if head_only else "GET"
            with _HTTP_SESSION.request(method, upstream_url, headers=req_headers, stream=True, timeout=15) as r:
                self.send_response(r.status_code)
                self._add_cors()
                self.send_header("Content-Type", r.headers.get("Content-Type", default_mime))
                self.send_header("Accept-Ranges", "bytes")
                if "Content-Length" in r.headers:
                    self.send_header("Content-Length", r.headers["Content-Length"])
                if "Content-Range" in r.headers:
                    self.send_header("Content-Range", r.headers["Content-Range"])
                self.send_header("Cache-Control", "no-store")
                self.end_headers()

                if head_only:
                    return
                for chunk in r.iter_content(chunk_size=128 * 1024):
                    if not chunk:
                        continue
                    try:
                        self.wfile.write(chunk)
                    except (BrokenPipeError, ConnectionResetError):
                        break
        except Exception:
            try:
                self.send_error(HTTPStatus.BAD_GATEWAY, "Upstream stream error")
            except Exception:
                pass

    def _send_json(self, data: dict, status: HTTPStatus = HTTPStatus.OK, head_only: bool = False) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._add_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if not head_only:
            self.wfile.write(body)


def _local_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "127.0.0.1"


def main() -> int:
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
    server = ThreadingHTTPServer(("0.0.0.0", port), BlockTubeWebHandler)
    ip = _local_ip()
    print(f"🛡 BlockTube 무광고 듀얼 스트림 서버 실행 중 (Port {port})", flush=True)
    print(f"   - 맥 브라우저:     http://localhost:{port}", flush=True)
    print(f"   - 같은 Wi-Fi 폰:  http://{ip}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n서버를 종료합니다.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
