"""Shared HTTP transport and Stage 2 record helpers."""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[1] / "stage-1"))
from client import Client as StageOneClient
from client import TOKENS, advisory, advisory_record, await_healthy, deployment, equal, fixture, require
from operations import launch, parallel_calls


ECOSYSTEMS = ("crane", "heron", "plain", "wren")
OPS = "ops"


def pkg(ecosystem, package, version):
    return dict(ecosystem=ecosystem, package=package, version=version)


def finding(ecosystem, advisory_id, package, day, fixed, *, introduced=None, severity=75):
    ranges = [{"introduced": introduced, "fixed": fixed}]
    return {**advisory(advisory_id, package, severity, day, ranges), "ecosystem": ecosystem}


class Client(StageOneClient):
    def release(self, ecosystem, package, version, day=0, *, explicit=True, **kwargs):
        record = {**pkg(ecosystem, package, version), "day": day}
        body = record if explicit else {key: value for key, value in record.items() if key != "ecosystem"}
        return self.expect("POST", "/releases", caller="feed", body=body, status=201,
                           expected={"release": record}, **kwargs)

    def plan(self, day, slots, **kwargs):
        body = dict(day=day, slots=slots)
        response = self.expect("POST", "/plans", caller="ops", body=body, status=201, **kwargs)
        equal(sorted(response.body), ["plan"], "plan response fields")
        plan = response.body["plan"]
        equal(sorted(plan), ["day", "slots", "upgrades"], "plan fields")
        equal([plan["day"], plan["slots"]], [day, slots], "plan day and slots")
        require(isinstance(plan["upgrades"], list), "plan upgrades must be a list")
        return plan["upgrades"]

    def freeze(self, deployment_id, start, until, day, *, caller="ops", **kwargs):
        body = {"deployment_id": deployment_id, "from": start, "until": until, "day": day}
        return self.expect("POST", "/freezes", caller=caller, body=body, status=201,
                           expected={"freeze": body}, **kwargs)

    def installed(self, deployment_id, *, caller="ops"):
        return self.expect("GET", f"/deployments/{deployment_id}", caller=caller).body["deployment"]


def exposure_ids(response):
    return [(row["deployment_id"], row["advisory_id"]) for row in response["exposures"]]
