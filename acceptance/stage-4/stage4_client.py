"""Stage 4 record and request helpers on the shared acceptance transport."""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[1] / "stage-3"))

from stage3_client import Client as StageThreeClient
from stage3_client import (
    StageTwoClient, await_healthy, deployment, equal, exposure_ids, finding,
    launch, parallel_calls, pkg, require, requirement,
)
from common import advisory_record


class Client(StageThreeClient):
    def publish(self, body, **kwargs):
        record = {
            **advisory_record(body),
            "ecosystem": body.get("ecosystem", "plain"),
            "amended_day": None,
            "withdrawn_day": None,
        }
        return self.expect("POST", "/advisories", caller="feed", body=body,
                           expected={"advisory": record}, status=201, **kwargs)

    def at(self, day, count=0, overdue=0, exploited=0, risk=0, *, known=None):
        query = {"as_of": day}
        if known is not None:
            query["known"] = known
        self.expect("GET", "/summary", caller="ops", query=query, expected={
            "day": day, "open_exposures": count, "overdue": overdue,
            "exploited_open": exploited, "risk": risk,
        })

    def accept(self, deployment_id, advisory_id, day, until, *, caller="ops", **kwargs):
        body = dict(deployment_id=deployment_id, advisory_id=advisory_id, day=day, until=until)
        expected = {"acceptance": {"deployment_id": deployment_id, "advisory_id": advisory_id,
                                   "from": day, "until": until}}
        return self.expect("POST", "/acceptances", caller=caller, body=body,
                           status=201, expected=expected, **kwargs)
