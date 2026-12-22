from __future__ import annotations

import hashlib
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path, PurePosixPath
from uuid import UUID, uuid4

from app.core.config import Settings
from app.core.errors import AppError
from app.services.voice_audio import validate_answer_wav


class VoiceQaStorage:
    """Confined, atomic voice storage with no system-disk fallback in USB mode."""

    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    @property
    def root(self) -> Path:
        configured = self.settings.voice_qa_state_root
        if configured is None:
            configured = Path(__file__).resolve().parents[2] / "data" / "state"
        return configured.resolve()

    @staticmethod
    def _relative(session_id: UUID, turn_id: UUID, filename: str) -> str:
        return PurePosixPath("voice-qa", str(session_id), str(turn_id), filename).as_posix()

    def resolve(self, reference: str) -> Path:
        pure = PurePosixPath(reference)
        if pure.is_absolute() or ".." in pure.parts or pure.parts[:1] != ("voice-qa",):
            raise AppError(
                code="VOICE_STORAGE_INVALID_REFERENCE",
                message="The voice audio reference is invalid.",
                status_code=422,
            )
        target = (self.root / Path(*pure.parts)).resolve()
        if not target.is_relative_to(self.root):
            raise AppError(
                code="VOICE_STORAGE_INVALID_REFERENCE",
                message="The voice audio reference is invalid.",
                status_code=422,
            )
        return target

    def write_bytes_atomic(
        self,
        *,
        session_id: UUID,
        turn_id: UUID,
        filename: str,
        content: bytes,
    ) -> tuple[str, str]:
        if self.settings.runtime_mode == "usb_license" and self.settings.vault_storage_root is None:
            raise AppError(
                code="USB_NOT_FOUND",
                message="Licensed removable storage is unavailable.",
                status_code=503,
                retryable=True,
            )
        if not content:
            raise AppError(
                code="VOICE_STORAGE_WRITE_FAILED",
                message="Empty voice-turn content cannot be persisted.",
                status_code=422,
            )
        reference = self._relative(session_id, turn_id, filename)
        target = self.resolve(reference)
        temporary = target.with_name(f".{target.name}.{uuid4().hex}.tmp")
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            with temporary.open("xb") as stream:
                stream.write(content)
                stream.flush()
                os.fsync(stream.fileno())
            if target.exists():
                current = hashlib.sha256(target.read_bytes()).hexdigest()
                incoming = hashlib.sha256(content).hexdigest()
                if current != incoming:
                    raise AppError(
                        code="VOICE_STORAGE_CONTENT_CONFLICT",
                        message="A different audio object already exists at this reference.",
                        status_code=409,
                    )
                temporary.unlink(missing_ok=True)
                return reference, current
            os.replace(temporary, target)
        except AppError:
            try:
                temporary.unlink(missing_ok=True)
            except OSError:
                pass
            raise
        except OSError as exc:
            try:
                temporary.unlink(missing_ok=True)
            except OSError:
                pass
            raise AppError(
                code="VOICE_STORAGE_WRITE_FAILED",
                message="Voice audio could not be written to controlled storage.",
                status_code=503,
                retryable=True,
            ) from exc
        return reference, hashlib.sha256(content).hexdigest()

    def write_answer(
        self,
        *,
        session_id: UUID,
        turn_id: UUID,
        extension: str,
        content: bytes,
    ) -> tuple[str, str]:
        if extension != "wav":
            raise AppError(
                code="VOICE_STORAGE_INVALID_FORMAT",
                message="Answer audio must use the approved WAV format.",
                status_code=422,
            )
        validate_answer_wav(content)
        return self.write_bytes_atomic(
            session_id=session_id,
            turn_id=turn_id,
            filename=f"answer.{extension}",
            content=content,
        )

    def write_answer_text(
        self,
        *,
        session_id: UUID,
        turn_id: UUID,
        content: str,
    ) -> tuple[str, str]:
        encoded = content.encode("utf-8")
        if not content.strip() or len(encoded) > 64 * 1024:
            raise AppError(
                code="VOICE_ANSWER_TEXT_INVALID",
                message="The answer text checkpoint is invalid.",
                status_code=422,
            )
        return self.write_bytes_atomic(
            session_id=session_id,
            turn_id=turn_id,
            filename="answer.txt",
            content=encoded,
        )

    def read_text_checkpoint(
        self,
        reference: str,
        *,
        expected_sha256: str,
        kind: str,
    ) -> str:
        try:
            path = self.open_for_read(reference)
        except AppError as exc:
            if exc.code != "VOICE_AUDIO_NOT_FOUND":
                raise
            raise AppError(
                code="VOICE_TEXT_NOT_FOUND",
                message="The protected voice text checkpoint is unavailable.",
                status_code=409,
            ) from exc
        try:
            content = path.read_bytes()
        except OSError as exc:
            raise AppError(
                code="VOICE_TEXT_NOT_FOUND",
                message="The protected voice text checkpoint is unavailable.",
                status_code=409,
            ) from exc
        if not content or len(content) > 64 * 1024:
            raise AppError(
                code="VOICE_TEXT_INVALID",
                message="The protected voice text checkpoint is invalid.",
                status_code=409,
            )
        digest = hashlib.sha256(content).hexdigest()
        if digest != expected_sha256:
            raise AppError(
                code="VOICE_TEXT_HASH_MISMATCH",
                message="The protected voice text checkpoint failed verification.",
                status_code=409,
            )
        try:
            text = content.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise AppError(
                code="VOICE_TEXT_INVALID",
                message="The protected voice text checkpoint is invalid.",
                status_code=409,
            ) from exc
        if not text.strip() or kind not in {"question", "answer"}:
            raise AppError(
                code="VOICE_TEXT_INVALID",
                message="The protected voice text checkpoint is invalid.",
                status_code=409,
            )
        return text

    def delete_reference(self, reference: str | None) -> None:
        if not reference:
            return
        path = self.resolve(reference)
        try:
            path.unlink(missing_ok=True)
        except OSError:
            return
        directory = path.parent
        while directory != self.root:
            try:
                directory.rmdir()
            except OSError:
                break
            directory = directory.parent

    def delete_session_questions(self, session_id: UUID, references: list[str]) -> None:
        for reference in references:
            if PurePosixPath(reference).parts[1:2] == (str(session_id),):
                self.delete_reference(reference)

    def open_for_read(self, reference: str):
        path = self.resolve(reference)
        if not path.is_file():
            raise AppError(
                code="VOICE_AUDIO_NOT_FOUND",
                message="The answer audio is unavailable.",
                status_code=404,
            )
        return path

    def cleanup_expired_answers(
        self,
        *,
        retention_hours: int,
        now: datetime | None = None,
    ) -> int:
        """Remove only controlled answer artifacts older than the retention window."""

        cutoff = (now or datetime.now(UTC)) - timedelta(hours=retention_hours)
        voice_root = self.resolve("voice-qa/placeholder").parent
        if not voice_root.is_dir():
            return 0
        deleted = 0
        for answer in voice_root.glob("*/*/answer.*"):
            resolved = answer.resolve()
            if (
                not resolved.is_relative_to(voice_root)
                or resolved.suffix.lower() not in {".wav", ".mp3", ".txt"}
            ):
                continue
            try:
                modified = datetime.fromtimestamp(resolved.stat().st_mtime, tz=UTC)
                if modified < cutoff:
                    resolved.unlink()
                    deleted += 1
            except OSError:
                continue
        return deleted

    def cleanup_expired_questions(
        self,
        *,
        retention_hours: int,
        now: datetime | None = None,
        dry_run: bool = False,
    ) -> int:
        """Count or remove expired question WAVs under the controlled root only."""

        cutoff = (now or datetime.now(UTC)) - timedelta(hours=retention_hours)
        voice_root = self.resolve("voice-qa/placeholder").parent
        if not voice_root.is_dir():
            return 0
        affected = 0
        for question in voice_root.glob("*/*/question.*"):
            resolved = question.resolve()
            if not resolved.is_relative_to(voice_root) or resolved.suffix.lower() != ".wav":
                continue
            try:
                modified = datetime.fromtimestamp(resolved.stat().st_mtime, tz=UTC)
                if modified < cutoff:
                    affected += 1
                    if not dry_run:
                        resolved.unlink()
            except OSError:
                continue
        return affected
