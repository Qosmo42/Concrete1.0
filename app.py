"""Entry point for OCCI (Offline Conversation Copilot).

Sets offline environment variables before importing any runtime libraries,
installs the socket-level offline guard, loads validated configuration,
configures local rotating logging, verifies ``models/MANIFEST.json``, and
launches the desktop window.
"""

from __future__ import annotations

import os

# Force offline mode for any library that checks standard Hugging Face flags.
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_DATASETS_OFFLINE"] = "1"

import argparse  # noqa: E402
import logging  # noqa: E402
import multiprocessing  # noqa: E402
import sys  # noqa: E402

from occi import __version__  # noqa: E402
from occi.config import (
    apply_auto_low_memory,
    get_app_dir,
    get_data_dir,
    load_config,
)  # noqa: E402
from occi.system.logging_setup import configure_logging  # noqa: E402
from occi.system.model_manifest import (
    MANIFEST_CACHE_FILENAME,
    verify_manifest,
)  # noqa: E402
from occi.system.offline_guard import (
    check_windows_firewall_rule,
    install_offline_guard,
)  # noqa: E402


def main(argv: list[str] | None = None) -> int:
    """Initialize OCCI subsystems and start the Qt desktop application."""
    parser = argparse.ArgumentParser(description="OCCI — Offline Conversation Copilot")
    parser.add_argument(
        "--version",
        action="version",
        version=f"OCCI {__version__}",
    )
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Run offline guard, config, and model manifest checks without opening the UI.",
    )
    parser.add_argument(
        "--full-verify",
        action="store_true",
        help="Force full SHA-256 re-verification of all manifest model files (skip cache).",
    )
    args = parser.parse_args(argv)

    app_dir = get_app_dir()
    data_dir = get_data_dir()

    config = load_config()
    log_file = configure_logging(
        log_dir=data_dir / "logs",
        level=config.logging.level,
        max_bytes=config.logging.max_bytes,
        backup_count=config.logging.backup_count,
    )
    install_offline_guard(allow_loopback=config.system.allow_loopback)

    logger = logging.getLogger("occi.app")
    logger.info("Starting OCCI from %s (logs: %s)", app_dir, log_file)
    config, _auto_low_mem, startup_status_message = apply_auto_low_memory(config)
    if check_windows_firewall_rule() is False:
        fw_warn = (
            "Windows Firewall outbound block rule missing; Python offline guard active"
        )
        logger.warning(fw_warn)
        startup_status_message = (
            f"{startup_status_message} | {fw_warn}"
            if startup_status_message
            else fw_warn
        )

    active_asr_path = getattr(
        config.asr.models,
        config.asr.session_language,
        config.asr.models.english,
    )
    active_llm_path = (
        config.llm.custom_model_path or config.llm.get_active_profile().model_path
    )
    required_prefixes = tuple(
        p for p in (config.vad.model_path, active_asr_path, active_llm_path) if p
    )
    manifest_result = verify_manifest(
        app_dir=app_dir,
        cache_path=data_dir / MANIFEST_CACHE_FILENAME,
        required_prefixes=required_prefixes,
        full_verify=args.full_verify,
        defer_changed_hash=not args.check_only and not args.full_verify,
    )

    if args.check_only:
        print(manifest_result.format_summary())
        return 0 if manifest_result.ok else 1

    from PySide6.QtWidgets import QApplication

    from occi.ui.main_window import MainWindow

    qt_app = QApplication(sys.argv)
    window = MainWindow(
        config=config,
        manifest_result=manifest_result,
        startup_status_message=startup_status_message,
    )
    window.show()
    return qt_app.exec()


if __name__ == "__main__":
    multiprocessing.freeze_support()
    raise SystemExit(main())
