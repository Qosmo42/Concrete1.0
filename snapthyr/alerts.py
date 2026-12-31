"""Alerting (FR9): job failure, replication delay, integrity and security events.

Every alert is stored in the catalogue (shown on the dashboard), written to a log
file, and - when configured - published to an Amazon SNS topic (e-mail / SMS).
"""

from __future__ import annotations

import logging
from collections.abc import Callable

from .catalog import Catalog

log = logging.getLogger("snapthyr.alerts")

SEVERITIES = ("info", "warning", "critical")
KINDS = (
    "job_ok",
    "job_failed",
    "replication_delay",
    "integrity_failure",
    "security_event",
    "dr_failover",
    "dr_drill",
    "key_event",
    "rpo_breach",
    "restore_failed",
    "health",
)


class Notifier:
    def __init__(
        self,
        catalog: Catalog,
        sns_client=None,
        topic_arn: str = "",
        sinks: list[Callable[[str, str, str], None]] | None = None,
    ):
        self.catalog = catalog
        self.sns = sns_client
        self.topic_arn = topic_arn
        self.sinks = sinks or []

    def alert(self, severity: str, kind: str, message: str) -> int:
        assert severity in SEVERITIES, severity
        aid = self.catalog.add_alert(severity, kind, message)
        getattr(
            log,
            "error" if severity == "critical" else "warning" if severity == "warning" else "info",
        )("[%s] %s: %s", severity.upper(), kind, message)
        if self.sns and self.topic_arn:
            try:
                self.sns.publish(
                    TopicArn=self.topic_arn,
                    Subject=f"Snapthyr {severity.upper()}: {kind}"[:99],
                    Message=message,
                )
            except Exception as e:  # noqa: BLE001 - alerting must never break a job
                log.error("SNS publish failed: %s", e)
        for sink in self.sinks:
            try:
                sink(severity, kind, message)
            except Exception:  # noqa: BLE001
                pass
        return aid
