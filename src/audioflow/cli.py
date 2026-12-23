"""CLI entry point for AudioFlow (--check diagnostics, --transcribe, Wispr Flow MCP bridge, or desktop GUI)."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Literal

from audioflow.config import load_config, resolve_parakeet_model_path, resolve_whisper_model_path
from audioflow.core_audio import enumerate_core_audio_sessions
from audioflow.devices import discover_wasapi_devices
from audioflow.meeting_detector import MeetingDetector
from audioflow.providers import ASRProviderRouter
from audioflow.session_manager import SessionManager
from audioflow.transcriber import load_audio_16k_mono
from audioflow.upstream_pipeline import UpstreamWhisperXSherpaBackend
from audioflow.wispr_control import detect_wispr_desktop_app
from audioflow.wispr_mcp import (
    FileTokenStorage,
    WisprFlowMCPClient,
    export_session_transcript,
    find_imported_wispr_meetings,
    list_local_sessions,
    save_wispr_transcript_locally,
    sync_accessible_meetings,
    wispr_sdk_available,
)


def run_environment_check(config_path: Path | None = None) -> int:
    """Validate dependencies, WASAPI audio devices, Core Audio, offline ASR caches, and Fast Cloud readiness."""
    config = load_config(config_path)
    upstream = UpstreamWhisperXSherpaBackend(config)
    report: dict[str, object] = {
        "version": "0.5.0",
        "wispr_bridge_version": "0.6.0",
        "ui_version": "0.7.0",
        "storage_dir": str(config.resolved_storage_dir()),
        "retention_days": config.retention_days,
        "archive_format": config.audio.archive_format,
        "offline_model": None,
        "parakeet_model": None,
        "upstream_whisperx_sherpa_available": upstream.is_available(),
        "diarization_enabled": config.transcription.diarization_enabled,
        "available_providers": {},
        "selected_provider": config.transcription.provider,
        "effective_provider": None,
        "progressive_enabled": config.transcription.progressive_enabled,
        "cloud_enabled": bool(config.cloud_transcription.enabled and config.cloud_transcription.organization_authorized),
        "cloud_status": {},
        "wasapi_available": False,
        "default_mic": None,
        "default_loopback": None,
        "microphones": [],
        "loopbacks": [],
        "core_audio_sessions_available": False,
        "meeting_detector_scan": None,
        "recoverable_sessions_count": 0,
        "status": "FAIL",
    }

    ok = True
    try:
        model_path = resolve_whisper_model_path(config)
        report["offline_model"] = str(model_path)
    except Exception as exc:
        report["offline_model_error"] = str(exc)
        ok = False

    try:
        parakeet_path = resolve_parakeet_model_path(config)
        report["parakeet_model"] = str(parakeet_path)
    except Exception as exc:
        report["parakeet_model_note"] = str(exc)

    try:
        router = ASRProviderRouter(config)
        report["available_providers"] = router.available_providers()
        active_info = router.get_active_provider_info()
        report["active_provider_info"] = active_info
        report["effective_provider"] = active_info.get("effective_provider")
        report["cloud_status"] = router.get_cloud_status()
    except Exception as exc:
        report["provider_router_error"] = str(exc)

    discovery = discover_wasapi_devices()
    report["wasapi_available"] = discovery.wasapi_available
    if discovery.error:
        report["wasapi_error"] = discovery.error
    if not discovery.wasapi_available or discovery.default_mic is None or discovery.default_loopback is None:
        ok = False

    report["default_mic"] = discovery.default_mic.name if discovery.default_mic else None
    report["default_loopback"] = discovery.default_loopback.name if discovery.default_loopback else None
    report["microphones"] = [d.name for d in discovery.microphones]
    report["loopbacks"] = [d.name for d in discovery.loopbacks]

    core_snap = enumerate_core_audio_sessions()
    report["core_audio_sessions_available"] = core_snap.available
    if core_snap.error:
        report["core_audio_note"] = core_snap.error

    try:
        detector = MeetingDetector(config.meeting_detection)
        state, candidate = detector.scan_state_once()
        report["meeting_detector_scan"] = candidate.app_name if candidate else state.value
    except Exception as exc:
        report["meeting_detector_error"] = str(exc)

    try:
        mgr = SessionManager(config)
        recoverable = mgr.find_interrupted_sessions()
        report["recoverable_sessions_count"] = len(recoverable)
        mgr.shutdown(wait_for_transcription=False)
    except Exception as exc:
        report["recoverable_sessions_error"] = str(exc)

    try:
        tok_storage = FileTokenStorage(config.resolved_wispr_token_path())
        imported_map = find_imported_wispr_meetings(config.resolved_storage_dir())
        report["wispr_mcp"] = {
            "enabled": config.wispr_mcp.enabled,
            "sdk_available": wispr_sdk_available(),
            "server_url": config.wispr_mcp.server_url,
            "has_cached_oauth_token": tok_storage.has_tokens(),
            "credential_backend": tok_storage.backend_name,
            "token_encrypted": tok_storage.is_encrypted_on_disk(),
            "auto_sync_enabled": config.wispr_mcp.auto_sync_enabled,
            "token_storage_path": str(config.resolved_wispr_token_path()),
            "imported_meetings_count": len(imported_map),
        }
        report["wispr_desktop_control"] = detect_wispr_desktop_app().to_dict()
    except Exception as exc:
        report["wispr_mcp_error"] = str(exc)

    report["status"] = "OK" if ok else "FAIL"
    print(json.dumps(report, indent=2))
    return 0 if ok else 1


def run_transcribe_cli(
    audio_path: Path,
    system_audio_path: Path | None = None,
    output_dir: Path | None = None,
    language: str | None = None,
    config_path: Path | None = None,
    provider: str | None = None,
    cloud_provider: str | None = None,
) -> int:
    """Transcribe and diarize an audio file using local offline or authorized Fast Cloud pipeline."""
    config = load_config(config_path)
    if language:
        config.transcription.language = language
    if provider:
        config.transcription.provider = provider  # type: ignore[assignment]
    if cloud_provider:
        config.cloud_transcription.provider = cloud_provider  # type: ignore[assignment]

    target = audio_path.resolve()
    if not target.is_file():
        print(json.dumps({"status": "ERROR", "error": f"Audio file not found: {target}"}))
        return 1

    out = (output_dir or (target.parent / f"{target.stem}_transcript")).resolve()
    sys_target = system_audio_path.resolve() if system_audio_path else None

    if provider is None and config.transcription.provider == "whisperx_sherpa":
        backend = UpstreamWhisperXSherpaBackend(config)
        result = backend.transcribe_file(target, out, system_audio_path=sys_target, language=language)
    else:
        router = ASRProviderRouter(config)
        _, dur = load_audio_16k_mono(target)
        sys_dur = load_audio_16k_mono(sys_target)[1] if (sys_target and sys_target.is_file()) else 0.0
        metadata = {
            "session_id": out.name,
            "started_at": "",
            "duration_seconds": round(max(dur, sys_dur), 3),
            "trigger_mode": "cli_transcribe",
            "meeting_app": None,
            "mic_device_name": str(target),
            "loopback_device_name": str(sys_target) if sys_target else None,
        }
        sys_path = sys_target if sys_target is not None else (out / "__no_system_audio__.wav")
        result = router.transcribe_session(
            session_dir=out,
            mic_wav=target,
            system_wav=sys_path,
            metadata=metadata,
        )

    print(
        json.dumps(
            {
                "status": "OK",
                "provider": result.provider,
                "is_cloud": result.is_cloud,
                "duration_seconds": result.audio_duration_seconds,
                "elapsed_seconds": result.elapsed_seconds,
                "real_time_factor": result.real_time_factor,
                "segments": len(result.segments),
                "transcript_txt": str(result.transcript_txt_path),
                "transcript_json": str(result.transcript_json_path),
            },
            indent=2,
        )
    )
    return 0


def _print_auth_url(url: str) -> None:
    print(f"WISPR_OAUTH_URL: {url}", file=sys.stderr, flush=True)


def run_wispr_connect(config_path: Path | None = None) -> int:
    """Connect to Wispr Flow Remote MCP via browser OAuth and list discovered tools."""
    config = load_config(config_path)
    client = WisprFlowMCPClient(config)
    tools = client.connect_and_discover_sync(interactive=True, on_auth_url=_print_auth_url)
    print(
        json.dumps(
            {
                "status": "OK",
                "server_url": config.wispr_mcp.server_url,
                "token_cached": client.has_cached_auth(),
                "tool_count": len(tools),
                "tools": [
                    {
                        "name": t.name,
                        "description": t.description,
                        "input_schema": t.input_schema,
                    }
                    for t in tools
                ],
            },
            indent=2,
            ensure_ascii=False,
        )
    )
    return 0


def run_wispr_list(query: str = "", limit: int = 25, config_path: Path | None = None) -> int:
    """List accessible Wispr Flow meetings and mark locally imported duplicates."""
    config = load_config(config_path)
    client = WisprFlowMCPClient(config)
    meetings = client.list_meetings_sync(
        query=query,
        limit=limit,
        interactive=not client.has_cached_auth(),
        on_auth_url=_print_auth_url,
    )
    imported = find_imported_wispr_meetings(config.resolved_storage_dir())
    print(
        json.dumps(
            {
                "status": "OK",
                "count": len(meetings),
                "meetings": [
                    {
                        "meeting_id": m.meeting_id,
                        "title": m.title,
                        "started_at": m.started_at,
                        "ended_at": m.ended_at,
                        "modified_at": m.modified_at,
                        "duration_seconds": m.duration_seconds,
                        "status": m.status,
                        "finalized": m.finalized,
                        "has_transcript": m.has_transcript,
                        "participants": list(m.participants),
                        "already_imported": m.meeting_id in imported,
                        "local_session_dir": str(imported[m.meeting_id]) if m.meeting_id in imported else None,
                    }
                    for m in meetings
                ],
            },
            indent=2,
            ensure_ascii=False,
        )
    )
    return 0


def run_wispr_import(meeting_id: str, config_path: Path | None = None) -> int:
    """Retrieve a Wispr Flow meeting transcript via MCP and save it locally."""
    config = load_config(config_path)
    client = WisprFlowMCPClient(config)
    transcript = client.get_meeting_transcript_sync(
        meeting_id=meeting_id,
        interactive=not client.has_cached_auth(),
        on_auth_url=_print_auth_url,
    )
    result = save_wispr_transcript_locally(config.resolved_storage_dir(), transcript)
    print(
        json.dumps(
            {
                "status": "OK",
                "meeting_id": result.meeting_id,
                "title": result.title,
                "duplicate": result.duplicate,
                "updated": result.updated,
                "segment_count": result.segment_count,
                "has_timestamps": result.has_timestamps,
                "has_speaker_labels": result.has_speaker_labels,
                "session_dir": str(result.session_dir),
                "transcript_txt": str(result.transcript_txt_path),
                "transcript_json": str(result.transcript_json_path),
                "metadata_json": str(result.metadata_path),
            },
            indent=2,
            ensure_ascii=False,
        )
    )
    return 0


def run_wispr_sync(limit: int = 25, config_path: Path | None = None) -> int:
    """Synchronize accessible completed Wispr Flow meetings without duplicating existing imports."""
    config = load_config(config_path)
    client = WisprFlowMCPClient(config)
    report = sync_accessible_meetings(
        client=client,
        storage_dir=config.resolved_storage_dir(),
        max_meetings=limit,
        interactive=not client.has_cached_auth(),
    )
    print(
        json.dumps(
            {
                "status": "OK",
                "imported_count": len(report.imported),
                "imported": [
                    {
                        "meeting_id": r.meeting_id,
                        "title": r.title,
                        "session_dir": str(r.session_dir),
                        "segment_count": r.segment_count,
                    }
                    for r in report.imported
                ],
                "updated_count": len(report.updated),
                "updated": [
                    {
                        "meeting_id": r.meeting_id,
                        "title": r.title,
                        "session_dir": str(r.session_dir),
                        "segment_count": r.segment_count,
                    }
                    for r in report.updated
                ],
                "skipped_duplicates": list(report.skipped_duplicates),
                "errors": list(report.errors),
                "auto_sync_supported": report.auto_sync_supported,
                "limitation_note": report.limitation_note,
            },
            indent=2,
            ensure_ascii=False,
        )
    )
    return 0


def run_wispr_status(config_path: Path | None = None) -> int:
    """Report offline Wispr Flow bridge status and locally imported sessions."""
    config = load_config(config_path)
    storage_dir = config.resolved_storage_dir()
    tok = FileTokenStorage(config.resolved_wispr_token_path())
    sessions = list_local_sessions(storage_dir)
    wispr_sessions = [s for s in sessions if s.get("wispr_meeting_id")]
    print(
        json.dumps(
            {
                "status": "OK",
                "enabled": config.wispr_mcp.enabled,
                "sdk_available": wispr_sdk_available(),
                "server_url": config.wispr_mcp.server_url,
                "has_cached_oauth_token": tok.has_tokens(),
                "credential_backend": tok.backend_name,
                "token_encrypted": tok.is_encrypted_on_disk(),
                "auto_sync_enabled": config.wispr_mcp.auto_sync_enabled,
                "storage_dir": str(storage_dir),
                "total_local_sessions": len(sessions),
                "wispr_imported_count": len(wispr_sessions),
                "wispr_sessions": wispr_sessions,
            },
            indent=2,
            ensure_ascii=False,
        )
    )
    return 0


def run_wispr_export(
    session_ref: str,
    export_path: Path | None = None,
    fmt: Literal["txt", "json", "md"] = "txt",
    config_path: Path | None = None,
) -> int:
    """Export a locally saved AudioFlow or Wispr transcript completely offline."""
    config = load_config(config_path)
    storage_dir = config.resolved_storage_dir()
    candidate = Path(session_ref)
    if not candidate.is_dir():
        candidate = storage_dir / session_ref
    if not candidate.is_dir():
        print(json.dumps({"status": "ERROR", "error": f"Session not found: {session_ref}"}))
        return 1

    dest = export_path or (candidate / f"exported_transcript.{fmt}")
    out_path = export_session_transcript(candidate, dest, fmt=fmt)
    print(
        json.dumps(
            {
                "status": "OK",
                "session_dir": str(candidate),
                "export_format": fmt,
                "exported_path": str(out_path),
            },
            indent=2,
            ensure_ascii=False,
        )
    )
    return 0


def main(argv: list[str] | None = None) -> int:
    """Parse CLI arguments and launch AudioFlow GUI, transcribe audio, or run checks."""
    parser = argparse.ArgumentParser(
        prog="audioflow",
        description="AudioFlow v0.7 — Wispr-First Companion & Offline Local Transcriber",
    )
    parser.add_argument("--check", action="store_true", help="Run non-interactive environment & device check.")
    parser.add_argument("--smoke-gui", action="store_true", help="Launch GUI briefly and auto-close for smoke test.")
    parser.add_argument("--transcribe", type=Path, default=None, help="Transcribe and diarize an audio file.")
    parser.add_argument("--system-audio", type=Path, default=None, help="Optional companion system audio track.")
    parser.add_argument("--output-dir", type=Path, default=None, help="Output directory for --transcribe.")
    parser.add_argument("--language", type=str, default=None, help="Language hint (e.g., it, en, auto).")
    parser.add_argument(
        "--provider",
        type=str,
        default=None,
        choices=[
            "whisperx_sherpa",
            "fast_cloud",
            "free_cloud",
            "parakeet_local",
            "whisper_local",
            "automatic_local",
        ],
        help="Override ASR provider mode for --transcribe.",
    )
    parser.add_argument(
        "--cloud-provider",
        type=str,
        default=None,
        choices=["groq_whisper_v3_turbo", "groq_whisper_v3", "gemini_transcribe"],
        help="Select Fast Cloud provider when --provider fast_cloud is used.",
    )
    parser.add_argument("--wispr-connect", action="store_true", help="Authenticate via Wispr Flow MCP OAuth and list tools.")
    parser.add_argument("--wispr-list", action="store_true", help="List accessible Wispr Flow meetings.")
    parser.add_argument("--wispr-import", type=str, default=None, help="Import a Wispr Flow meeting transcript by ID.")
    parser.add_argument("--wispr-sync", action="store_true", help="Sync accessible completed Wispr Flow meetings.")
    parser.add_argument("--wispr-status", action="store_true", help="Show offline Wispr Flow bridge and local session status.")
    parser.add_argument("--wispr-export", type=str, default=None, help="Offline export of a local session ID or directory.")
    parser.add_argument("--export-path", type=Path, default=None, help="Destination file path for --wispr-export.")
    parser.add_argument(
        "--export-format",
        type=str,
        default="txt",
        choices=["txt", "json", "md"],
        help="Export format for --wispr-export.",
    )
    parser.add_argument("--query", type=str, default="", help="Optional search query for --wispr-list.")
    parser.add_argument("--limit", type=int, default=25, help="Max meetings for --wispr-list / --wispr-sync.")
    parser.add_argument("--config", type=Path, default=None, help="Optional path to settings.yaml.")
    args = parser.parse_args(argv)

    if args.check:
        return run_environment_check(args.config)

    if args.wispr_status:
        return run_wispr_status(args.config)

    if args.wispr_export is not None:
        return run_wispr_export(
            session_ref=args.wispr_export,
            export_path=args.export_path,
            fmt=args.export_format,
            config_path=args.config,
        )

    if args.wispr_connect:
        return run_wispr_connect(args.config)

    if args.wispr_list:
        return run_wispr_list(query=args.query, limit=args.limit, config_path=args.config)

    if args.wispr_import is not None:
        return run_wispr_import(meeting_id=args.wispr_import, config_path=args.config)

    if args.wispr_sync:
        return run_wispr_sync(limit=args.limit, config_path=args.config)

    if args.transcribe is not None:
        return run_transcribe_cli(
            audio_path=args.transcribe,
            system_audio_path=args.system_audio,
            output_dir=args.output_dir,
            language=args.language,
            config_path=args.config,
            provider=args.provider,
            cloud_provider=args.cloud_provider,
        )

    from audioflow.gui import launch_gui

    auto_close_ms = 1500 if args.smoke_gui else None
    return launch_gui(config_path=args.config, auto_close_ms=auto_close_ms)
