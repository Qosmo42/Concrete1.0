"""Event Manager – Deduplication and persistence bridge into ROAD MEMORY."""

from __future__ import annotations

from pathlib import Path
from typing import Iterable

from config.settings import (
    DEFAULT_DB_PATH,
    DEFAULT_THRESHOLDS,
    RISK_ELEVATED,
    RISK_MODERATE,
    ThresholdConfig,
)
from modules.analytics.near_miss import NearMissEvent
from modules.analytics.road_memory import save_event
from modules.harp.risk_engine import RiskResult


class EventManager:
    """Saves candidate HARP and Near-Miss events with frame-based deduplication."""

    def __init__(
        self,
        video_name: str,
        camera_zone_id: str,
        db_path: str | Path = DEFAULT_DB_PATH,
        thresholds: ThresholdConfig = DEFAULT_THRESHOLDS,
    ) -> None:
        self.video_name = video_name
        self.camera_zone_id = camera_zone_id
        self.db_path = Path(db_path)
        self.thresholds = thresholds
        self._last_saved_frame: dict[str, int] = {}
        self.saved_count: int = 0

    def _can_save(self, dedup_key: str, frame_number: int, cooldown: int) -> bool:
        last_frame = self._last_saved_frame.get(dedup_key)
        if last_frame is None:
            return True
        return (frame_number - last_frame) >= cooldown

    def record_harp_risk(
        self,
        risk: RiskResult,
        frame_number: int,
        min_levels: tuple[str, ...] = (RISK_MODERATE, RISK_ELEVATED),
    ) -> int | None:
        """Persist a HARP candidate event if its level qualifies and cooldown elapsed."""
        if not risk.sufficient_evidence or risk.level not in min_levels:
            return None

        key = f"HARP:{self.camera_zone_id}:{risk.level}"
        if not self._can_save(key, frame_number, self.thresholds.event_cooldown_frames):
            return None

        explanation = " ".join(risk.reasons)
        event_id = save_event(
            video_name=self.video_name,
            frame_number=frame_number,
            level=risk.level,
            score=risk.score,
            explanation=explanation,
            db_path=self.db_path,
            camera_zone_id=self.camera_zone_id,
            event_category="HARP_OCCLUSION_CANDIDATE",
            confidence=risk.confidence,
            review_status="Pending Review",
        )
        self._last_saved_frame[key] = frame_number
        self.saved_count += 1
        return event_id

    def record_near_miss_events(
        self,
        events: Iterable[NearMissEvent],
    ) -> list[int]:
        """Persist candidate Near-Miss interactions with per-pair cooldown deduplication."""
        saved_ids: list[int] = []
        for ev in events:
            pair = tuple(sorted(ev.track_ids))
            key = f"NM:{ev.measurement_basis}:{pair[0]}:{pair[1]}"
            if not self._can_save(key, ev.frame_index, self.thresholds.near_miss_cooldown_frames):
                continue

            event_id = save_event(
                video_name=self.video_name,
                frame_number=ev.frame_index,
                level=ev.risk_level,
                score=ev.risk_score,
                explanation=ev.explanation,
                db_path=self.db_path,
                camera_zone_id=self.camera_zone_id,
                event_category=ev.event_category,
                confidence=ev.confidence,
                review_status=ev.review_status,
            )
            self._last_saved_frame[key] = ev.frame_index
            self.saved_count += 1
            saved_ids.append(event_id)
        return saved_ids
