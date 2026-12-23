"""
Integration bridge to the completed Five-Engine Intelligence Engine.

Reuses `d:\\Clear_air_window\\Five-Engine\\engine_pipeline.py` directly without
duplicating any algorithms.
"""

from __future__ import annotations

import logging
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import BaseConfig
from app.middleware.authentication import AppError
from app.repositories.repos import Repositories
from app.utils.security import utc_now

logger = logging.getLogger(__name__)


def _parse_practice_window(practice_date: str, start_time: str, end_time: str) -> tuple[datetime, datetime]:
    try:
        start_dt = datetime.fromisoformat(f"{practice_date}T{start_time}:00+00:00").astimezone(timezone.utc)
        end_dt = datetime.fromisoformat(f"{practice_date}T{end_time}:00+00:00").astimezone(timezone.utc)
    except ValueError as exc:
        raise AppError(
            "Invalid practice date/time format. Use YYYY-MM-DD and HH:MM (24-hour).",
            "INVALID_PRACTICE_WINDOW",
            400,
        ) from exc
    if end_dt <= start_dt:
        raise AppError("Practice end_time must be after start_time.", "INVALID_PRACTICE_WINDOW", 400)
    return start_dt, end_dt


class IntelligenceService:
    def __init__(self, config: BaseConfig, repos: Repositories):
        self.config = config
        self.repos = repos
        self._engine: Any = None
        self._load_error: Optional[str] = None
        self._load_engine()

    def _load_engine(self) -> None:
        engine_dir = Path(self.config.FIVE_ENGINE_PATH)
        if not engine_dir.exists():
            self._load_error = f"Five-Engine directory not found at {engine_dir}"
            logger.error(self._load_error)
            return
        if str(engine_dir) not in sys.path:
            sys.path.insert(0, str(engine_dir))
        try:
            from config import get_config as get_engine_config
            from engine_pipeline import ClearAirWindowEngine

            eng_cfg = get_engine_config()
            # Keep Five-Engine DB disconnected here; Backend manages MongoDB persistence
            self._engine = ClearAirWindowEngine(config=eng_cfg, connect_db=False)
            self._load_error = None
            logger.info("Successfully loaded Five-Engine from %s", engine_dir)
        except Exception as exc:
            self._load_error = str(exc)
            logger.exception("Failed to load Five-Engine: %s", exc)

    @property
    def is_available(self) -> bool:
        return self._engine is not None

    def health(self) -> Dict[str, Any]:
        if not self.is_available:
            return {"available": False, "error": self._load_error}
        return {
            "available": True,
            "engine_path": self.config.FIVE_ENGINE_PATH,
            "model_status": self._engine.get_model_status(),
        }

    def list_registered_grounds(
        self,
        *,
        latitude: Optional[float] = None,
        longitude: Optional[float] = None,
        max_radius_km: float = 50.0,
        active_only: bool = True,
    ) -> List[dict]:
        query = {"is_active": True} if active_only else {}
        db_grounds = self.repos.grounds.find_many(query)
        grounds = db_grounds if db_grounds else (
            self._engine.get_grounds() if self.is_available else []
        )

        if latitude is not None and longitude is not None and self.is_available:
            from engines.spatial_engine.distance import haversine_km

            filtered = []
            for g in grounds:
                glat = g.get("latitude")
                glon = g.get("longitude")
                if glat is None or glon is None:
                    continue
                dist = haversine_km(latitude, longitude, float(glat), float(glon))
                if dist <= max_radius_km:
                    item = dict(g)
                    item["distance_km"] = round(dist, 3)
                    filtered.append(item)
            filtered.sort(key=lambda x: x["distance_km"])
            return filtered
        return grounds

    def run_analysis(self, captain_doc: dict, data: dict) -> Dict[str, Any]:
        if not self.is_available:
            raise AppError(
                f"Intelligence engine is unavailable: {self._load_error}",
                "ENGINE_UNAVAILABLE",
                503,
            )

        start_dt, end_dt = _parse_practice_window(
            data["practice_date"], data["start_time"], data["end_time"]
        )
        from schemas.input_schema import CompleteAnalysisRequest, LocationRequest, PracticeWindow

        # Optional subset of ground_ids
        grounds_override = None
        all_grounds = self.list_registered_grounds(active_only=True)
        if data.get("ground_ids"):
            wanted = set(data["ground_ids"])
            grounds_override = [g for g in all_grounds if g.get("ground_id") in wanted]
            if not grounds_override:
                raise AppError("None of the supplied ground_ids were found.", "GROUNDS_NOT_FOUND", 404)
        elif all_grounds:
            grounds_override = all_grounds

        req = CompleteAnalysisRequest(
            location=LocationRequest(
                city=data.get("city", "Coimbatore"),
                latitude=float(data["latitude"]),
                longitude=float(data["longitude"]),
            ),
            practice_window=PracticeWindow(start=start_dt, end=end_dt),
            data_mode=data.get("data_mode") or self.config.ENGINE_DATA_MODE or "auto",
            grounds_override=grounds_override,
        )

        result = self._engine.run_complete_analysis(req)
        run_id = result["analysis_run_id"]
        now = utc_now()

        # Persist analysis run & ground assessments into Backend's MongoDB database
        run_doc = {
            **result,
            "requested_by": captain_doc["_id"],
            "requested_by_id": str(captain_doc["_id"]),
            "practice_date": data["practice_date"],
            "start_time": data["start_time"],
            "end_time": data["end_time"],
            "created_at": now,
        }
        self.repos.analysis_runs.insert_one(run_doc)

        for ga in result.get("ground_analysis", []):
            rec_rank = (ga.get("decision") or {}).get("recommendation_rank")
            self.repos.ground_assessments.insert_one(
                {
                    "analysis_run_id": run_id,
                    "ground_id": ga.get("ground_id"),
                    "ground_name": ga.get("name"),
                    "recommendation_rank": rec_rank,
                    "assessment": ga,
                    "created_at": now,
                }
            )
        return result

    def get_analysis_for_captain(self, analysis_run_id: str, captain_doc: dict) -> dict:
        run = self.repos.analysis_runs.find_one({"analysis_run_id": analysis_run_id})
        if not run:
            raise AppError("Analysis run not found.", "NOT_FOUND", 404)
        if captain_doc.get("role") != "admin" and run.get("requested_by") != captain_doc["_id"]:
            raise AppError("You do not have access to this analysis run.", "FORBIDDEN", 403)
        return run
