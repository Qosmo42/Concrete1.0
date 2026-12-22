from __future__ import annotations

from datetime import UTC, datetime

from app.portable.diagnostics import DiagnosticCheck, DiagnosticReport, safe_diagnostic_json


def test_diagnostics_schema_cannot_expose_secrets_paths_or_content() -> None:
    report = DiagnosticReport(
        status="error",
        checked_at=datetime.now(UTC).isoformat(),
        checks=(
            DiagnosticCheck("asr_configuration", "error", "ASR_NOT_CONFIGURED"),
            DiagnosticCheck("usb_authorization", "error", "USB_DEVICE_MISMATCH"),
        ),
    )
    rendered = safe_diagnostic_json(report)
    assert "ASR_NOT_CONFIGURED" in rendered
    forbidden_values = (
        "api_key",
        "signature",
        "disk_serial",
        "transcript",
        "audio_content",
        "C:\\Users",
    )
    for forbidden in forbidden_values:
        assert forbidden not in rendered.casefold()
