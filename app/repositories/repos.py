"""Typed accessor bundle for all MongoDB repositories."""

from __future__ import annotations

from app.database import DatabaseManager
from app.repositories.base_repository import CollectionRepository


class Repositories:
    def __init__(self, db: DatabaseManager):
        self.db = db

    @property
    def users(self) -> CollectionRepository:
        return self.db.repo("users")

    @property
    def auth_tokens(self) -> CollectionRepository:
        return self.db.repo("auth_tokens")

    @property
    def revoked_tokens(self) -> CollectionRepository:
        return self.db.repo("revoked_tokens")

    @property
    def teams(self) -> CollectionRepository:
        return self.db.repo("teams")

    @property
    def team_members(self) -> CollectionRepository:
        return self.db.repo("team_members")

    @property
    def team_invitations(self) -> CollectionRepository:
        return self.db.repo("team_invitations")

    @property
    def grounds(self) -> CollectionRepository:
        return self.db.repo("grounds")

    @property
    def monitoring_stations(self) -> CollectionRepository:
        return self.db.repo("monitoring_stations")

    @property
    def air_quality_observations(self) -> CollectionRepository:
        return self.db.repo("air_quality_observations")

    @property
    def weather_observations(self) -> CollectionRepository:
        return self.db.repo("weather_observations")

    @property
    def air_quality_forecasts(self) -> CollectionRepository:
        return self.db.repo("air_quality_forecasts")

    @property
    def analysis_runs(self) -> CollectionRepository:
        return self.db.repo("analysis_runs")

    @property
    def ground_assessments(self) -> CollectionRepository:
        return self.db.repo("ground_assessments")

    @property
    def practice_plans(self) -> CollectionRepository:
        return self.db.repo("practice_plans")

    @property
    def team_messages(self) -> CollectionRepository:
        return self.db.repo("team_messages")

    @property
    def notifications(self) -> CollectionRepository:
        return self.db.repo("notifications")

    @property
    def admin_audit_logs(self) -> CollectionRepository:
        return self.db.repo("admin_audit_logs")
