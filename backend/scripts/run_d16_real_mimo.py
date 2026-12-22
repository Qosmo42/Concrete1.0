from __future__ import annotations

import argparse
import asyncio
import hashlib
import json
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

from app.asr import build_asr_provider
from app.core.config import Settings
from app.core.security import install_sensitive_log_filters, mask_tracking_id, safe_error_message
from app.services.model_gateway import MeetingEvidence, build_model_gateway
from app.tts import TtsRequest, build_tts_provider

_SPEECH_TEXT = "这是非敏感的小米模型验收音频。今天只测试语音识别链路，不包含个人信息。"
_ANALYSIS_SEGMENTS = (
    "测试会议确认本周完成接口联调。",
    "团队决定发布前执行回归测试，并由测试负责人跟进。",
)


def _request_id(value: str | None) -> str | None:
    return mask_tracking_id(value) if value else None


async def _run(report_path: Path) -> int:
    install_sensitive_log_filters()
    settings = Settings()
    if settings.asr_provider != "xiaomi_mimo":
        raise RuntimeError("D16 live ASR requires ASR_PROVIDER=xiaomi_mimo")
    if settings.model_provider != "xiaomi_mimo":
        raise RuntimeError("D16 live analysis requires MODEL_PROVIDER=xiaomi_mimo")
    if settings.tts_provider != "xiaomi_mimo":
        raise RuntimeError("D16 live fixture generation requires TTS_PROVIDER=xiaomi_mimo")

    asr = build_asr_provider(settings)
    if asr is None:
        raise RuntimeError("MiMo ASR provider is unavailable")
    gateway = build_model_gateway(settings)
    tts = build_tts_provider(settings)
    started_at = datetime.now(UTC)

    with tempfile.TemporaryDirectory(prefix="d16-mimo-live-") as temporary:
        tts_result = await tts.synthesize(
            TtsRequest(
                text=_SPEECH_TEXT,
                model=settings.tts_model,
                voice=settings.tts_voice,
                speed=settings.tts_speed,
                audio_format=settings.tts_format,
                sample_rate=settings.tts_sample_rate,
                request_id=f"d16-live-tts-{uuid4()}",
            )
        )
        audio_path = Path(temporary) / "non-sensitive.wav"
        await asyncio.to_thread(audio_path.write_bytes, tts_result.audio)
        audio_sha256 = hashlib.sha256(tts_result.audio).hexdigest()

        submitted = await asr.submit(
            str(audio_path),
            idempotency_key=f"d16-live-asr-{uuid4()}",
        )
        asr_result = submitted.result
        if asr_result is None:
            asr_result = await asr.get_result(submitted.provider_job_id)
        if not asr_result.full_text.strip() or not asr_result.segments:
            raise RuntimeError("MiMo ASR returned no usable transcript")
        ordered_segments = sorted(
            asr_result.segments,
            key=lambda item: (item.start_ms, item.end_ms),
        )
        if any(item.end_ms <= item.start_ms for item in ordered_segments):
            raise RuntimeError("MiMo ASR returned an invalid segment time range")

        evidence_ids = [uuid4(), uuid4()]
        analysis = await gateway.analyze_meeting(
            segments=[
                MeetingEvidence(
                    segment_id=segment_id,
                    sequence=index,
                    start_ms=(index - 1) * 1_000,
                    end_ms=index * 1_000,
                    speaker=f"Speaker {index}",
                    text=text,
                )
                for index, (segment_id, text) in enumerate(
                    zip(evidence_ids, _ANALYSIS_SEGMENTS, strict=True),
                    start=1,
                )
            ],
            prompt_version="d16-real-mimo-v1",
        )
        decoded = json.loads(analysis.content)
        if not isinstance(decoded, dict):
            raise RuntimeError("MiMo analysis did not return a JSON object")
        if set(decoded) != {"summary", "decisions", "action_items"}:
            raise RuntimeError("MiMo analysis returned an unexpected top-level schema")
        summary = decoded.get("summary")
        if not isinstance(summary, dict) or not isinstance(summary.get("key_points"), list):
            raise RuntimeError("MiMo analysis summary schema is invalid")
        candidates = [
            *summary["key_points"],
            *decoded.get("decisions", []),
            *decoded.get("action_items", []),
        ]
        known_source_ids = {str(item) for item in evidence_ids}
        source_ids_are_real = all(
            isinstance(item, dict)
            and isinstance(item.get("source_segment_ids"), list)
            and bool(item["source_segment_ids"])
            and set(item["source_segment_ids"]) <= known_source_ids
            for item in candidates
        )
        if not candidates or not source_ids_are_real:
            raise RuntimeError("MiMo analysis returned missing or forged source segment IDs")

        report = {
            "schema_version": 1,
            "executed_at": datetime.now(UTC).isoformat(),
            "status": "passed",
            "non_sensitive_fixture": True,
            "content_included": False,
            "secrets_included": False,
            "tts": {
                "provider": tts_result.provider,
                "model": tts_result.model,
                "request_id_masked": _request_id(tts_result.request_id),
                "audio_sha256": audio_sha256,
                "audio_duration_ms": tts_result.duration_ms,
                "provider_duration_ms": tts_result.total_duration_ms,
            },
            "asr": {
                "provider": asr_result.provider,
                "model": settings.asr_model,
                "request_id_masked": _request_id(asr_result.request_id),
                "segment_count": len(ordered_segments),
                "segment_order_valid": ordered_segments == list(asr_result.segments),
                "time_ranges_valid": True,
                "speaker_labels_present": any(item.speaker for item in ordered_segments),
                "transcript_sha256": hashlib.sha256(
                    asr_result.full_text.encode("utf-8")
                ).hexdigest(),
                "provider_duration_ms": asr_result.duration_ms,
            },
            "analysis": {
                "provider": analysis.provider,
                "model": analysis.model,
                "request_id_masked": _request_id(analysis.request_id),
                "provider_duration_ms": analysis.duration_ms,
                "summary_present": bool(summary.get("title") and summary.get("overview")),
                "key_point_count": len(summary["key_points"]),
                "decision_count": len(decoded.get("decisions", [])),
                "action_item_count": len(decoded.get("action_items", [])),
                "source_segment_ids_valid": source_ids_are_real,
            },
            "total_duration_ms": round(
                (datetime.now(UTC) - started_at).total_seconds() * 1_000
            ),
        }
    await asyncio.to_thread(report_path.parent.mkdir, parents=True, exist_ok=True)
    await asyncio.to_thread(
        report_path.write_text,
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"status={report['status']}")
    print(f"asr_segments={report['asr']['segment_count']}")
    print(f"analysis_sources_valid={report['analysis']['source_segment_ids_valid']}")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Run the redacted D16 live MiMo ASR and meeting-analysis acceptance test."
    )
    parser.add_argument(
        "--report",
        type=Path,
        default=Path("reports/D16_MIMO_ASR_ANALYSIS_REPORT.json"),
    )
    args = parser.parse_args()
    try:
        exit_code = asyncio.run(_run(args.report))
    except Exception as exc:
        print(f"status=failed error={safe_error_message(exc)}")
        raise SystemExit(1) from None
    raise SystemExit(exit_code)


if __name__ == "__main__":
    main()
