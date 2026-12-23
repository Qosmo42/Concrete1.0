"""
MongoDB Atlas connection manager and index setup for database `clear_air_window`.

Reuses the exact collections used by the Five-Engine intelligence pipeline plus
all user, team, invitation, practice plan, messaging, notification, and audit
collections.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from pymongo import ASCENDING, DESCENDING, GEOSPHERE, MongoClient
from pymongo.errors import PyMongoError

from app.config import BaseConfig
from app.repositories.base_repository import CollectionRepository, InMemoryCollection

logger = logging.getLogger(__name__)

ALL_COLLECTIONS = (
    "users",
    "auth_tokens",
    "revoked_tokens",
    "teams",
    "team_members",
    "team_invitations",
    "grounds",
    "monitoring_stations",
    "air_quality_observations",
    "weather_observations",
    "air_quality_forecasts",
    "analysis_runs",
    "ground_assessments",
    "practice_plans",
    "team_messages",
    "notifications",
    "admin_audit_logs",
)


class DatabaseManager:
    def __init__(self, config: BaseConfig):
        self.config = config
        self._client: Optional[MongoClient] = None
        self._db: Any = None
        self.is_mock = False
        self.is_connected = False
        self.last_error: Optional[str] = None
        self._repos: Dict[str, CollectionRepository] = {}

    def connect(self) -> bool:
        if self.config.USE_MOCK_DB:
            self.is_mock = True
            self.is_connected = True
            self.last_error = None
            self._repos = {
                name: CollectionRepository(InMemoryCollection(name), is_mock=True)
                for name in ALL_COLLECTIONS
            }
            return True

        uri = self.config.MONGODB_URI
        if not uri or "<CLUSTER_HOST>" in uri or "<PASSWORD>" in uri:
            self.last_error = (
                "MONGODB_URI is not fully configured (missing cluster host or credentials)."
            )
            self.is_connected = False
            logger.warning("MongoDB connection skipped: %s", self.last_error)
            # Still instantiate empty in-memory? NO — never silently fake persistence in prod/dev!
            return False

        try:
            self._client = MongoClient(
                uri,
                serverSelectionTimeoutMS=self.config.MONGODB_TIMEOUT_MS,
                tz_aware=True,
            )
            self._client.admin.command("ping")
            self._db = self._client[self.config.DATABASE_NAME]
            self.is_mock = False
            self.is_connected = True
            self.last_error = None
            self._repos = {
                name: CollectionRepository(self._db[name], is_mock=False)
                for name in ALL_COLLECTIONS
            }
            self.ensure_indexes()
            logger.info("Connected to MongoDB database '%s'.", self.config.DATABASE_NAME)
            return True
        except PyMongoError as exc:
            self.is_connected = False
            self.last_error = str(exc)
            logger.error("Failed to connect to MongoDB: %s", exc)
            return False

    def ensure_indexes(self) -> None:
        if not self.is_connected or self.is_mock or self._db is None:
            return
        db = self._db
        db["users"].create_index([("email", ASCENDING)], unique=True)
        db["users"].create_index([("role", ASCENDING), ("status", ASCENDING)])

        db["auth_tokens"].create_index([("token_hash", ASCENDING)], unique=True)
        db["auth_tokens"].create_index([("user_id", ASCENDING), ("purpose", ASCENDING)])

        db["revoked_tokens"].create_index([("jti", ASCENDING)], unique=True)

        db["teams"].create_index([("team_code", ASCENDING)], unique=True)
        db["teams"].create_index([("captain_id", ASCENDING)])

        db["team_members"].create_index(
            [("team_id", ASCENDING), ("user_id", ASCENDING)], unique=True
        )
        db["team_invitations"].create_index([("invitation_code_hash", ASCENDING)], unique=True)
        db["team_invitations"].create_index([("invitation_token_hash", ASCENDING)], sparse=True)

        db["grounds"].create_index([("ground_id", ASCENDING)], unique=True)
        db["grounds"].create_index([("location", GEOSPHERE)])

        db["monitoring_stations"].create_index([("station_id", ASCENDING)], unique=True)
        db["monitoring_stations"].create_index([("location", GEOSPHERE)])

        db["air_quality_observations"].create_index(
            [("station_id", ASCENDING), ("pollutant", ASCENDING), ("observed_at", ASCENDING)]
        )
        db["analysis_runs"].create_index([("requested_by", ASCENDING), ("created_at", DESCENDING)])
        db["analysis_runs"].create_index([("analysis_run_id", ASCENDING)], unique=True)

        db["ground_assessments"].create_index(
            [("analysis_run_id", ASCENDING), ("recommendation_rank", ASCENDING)]
        )
        db["practice_plans"].create_index([("team_id", ASCENDING), ("practice_date", ASCENDING)])
        db["practice_plans"].create_index([("captain_id", ASCENDING), ("created_at", DESCENDING)])

        db["team_messages"].create_index([("team_id", ASCENDING), ("created_at", DESCENDING)])
        db["notifications"].create_index(
            [("user_id", ASCENDING), ("is_read", ASCENDING), ("created_at", DESCENDING)]
        )
        db["admin_audit_logs"].create_index([("created_at", DESCENDING)])

    def repo(self, name: str) -> CollectionRepository:
        if not self.is_connected or name not in self._repos:
            # Attempt a lazy reconnect in case Atlas timed out briefly during startup
            self.connect()
        if not self.is_connected or name not in self._repos:
            raise RuntimeError(
                f"Database unavailable ({self.last_error or 'not connected'}). "
                "Configure MONGODB_URI in Backend/.env."
            )
        return self._repos[name]

    @property
    def status(self) -> Dict[str, Any]:
        return {
            "connected": self.is_connected,
            "is_mock": self.is_mock,
            "database": self.config.DATABASE_NAME,
            "last_error": self.last_error,
        }
