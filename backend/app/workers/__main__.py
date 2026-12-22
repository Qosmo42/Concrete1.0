from __future__ import annotations

import asyncio
import logging
import sys

from app.asr import build_asr_provider
from app.boot.client import exchange_worker_boot_credential, send_worker_heartbeat
from app.core.config import get_settings
from app.core.errors import AppError
from app.core.security import install_sensitive_log_filters
from app.db.database import Database
from app.portable.errors import PortableAuthorizationError
from app.portable.runtime import build_runtime_guard
from app.services.model_gateway import DisabledModelGateway, build_model_gateway
from app.tts import DisabledTtsProvider, build_tts_provider
from app.workers.analysis import MeetingAnalysisWorker
from app.workers.embedding import EmbeddingWorker
from app.workers.portable import run_once_with_authorization_monitor
from app.workers.transcription import TranscriptionWorker
from app.workers.voice_qa import VoiceQaWorker


async def _run() -> None:
    settings = get_settings()
    portable_guard = build_runtime_guard(settings)
    if settings.runtime_mode == "usb_license":
        await asyncio.to_thread(portable_guard.validate_now)
        portable_guard.apply_storage_paths()
    boot_session_token = await exchange_worker_boot_credential(settings)
    provider = build_asr_provider(settings)
    gateway = build_model_gateway(settings)
    tts_provider = build_tts_provider(settings)
    database = Database(settings.database_url, echo=settings.database_echo)
    workers: list[object] = []
    workers.append(
        EmbeddingWorker(
            database=database,
            gateway=gateway,
            settings=settings,
        )
    )
    if provider is not None:
        workers.append(
            TranscriptionWorker(
                database=database,
                provider=provider,
                settings=settings,
            )
        )
    if not isinstance(gateway, DisabledModelGateway):
        workers.append(
            MeetingAnalysisWorker(
                database=database,
                gateway=gateway,
                settings=settings,
            )
        )
    if (
        provider is not None
        and not isinstance(gateway, DisabledModelGateway)
        and not isinstance(tts_provider, DisabledTtsProvider)
    ):
        workers.append(
            VoiceQaWorker(
                database=database,
                asr_provider=provider,
                gateway=gateway,
                tts_provider=tts_provider,
                settings=settings,
            )
        )
    async def run_guarded(worker: object) -> None:
        while True:
            try:
                processed = await run_once_with_authorization_monitor(
                    worker,  # type: ignore[arg-type]
                    guard=portable_guard,
                    recheck_interval_seconds=settings.usb_recheck_interval_seconds,
                )
            except PortableAuthorizationError as exc:
                logging.getLogger(__name__).warning(
                    "portable authorization blocked worker error_code=%s",
                    exc.code,
                )
                await asyncio.sleep(settings.usb_recheck_interval_seconds)
                continue
            if not processed:
                await asyncio.sleep(settings.worker_poll_interval_seconds)

    async def report_liveness() -> None:
        while True:
            try:
                await send_worker_heartbeat(
                    settings,
                    boot_session_token=boot_session_token,
                )
            except AppError as exc:
                logging.getLogger(__name__).warning(
                    "worker heartbeat failed error_code=%s",
                    exc.code,
                )
            await asyncio.sleep(max(1.0, settings.worker_poll_interval_seconds))

    try:
        await asyncio.gather(
            report_liveness(),
            *(run_guarded(worker) for worker in workers),
        )
    finally:
        await database.dispose()


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    install_sensitive_log_filters()
    if sys.platform == "win32":
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            runner.run(_run())
    else:
        asyncio.run(_run())


if __name__ == "__main__":
    main()
