"""Stage 3 probes share only the frozen earlier acceptance transports and fixtures."""

import sys
from pathlib import Path

sys.path.append(str(Path(__file__).resolve().parents[1] / "stage-2"))
from common import Client as StageTwoClient
from common import await_healthy, deployment, equal, exposure_ids, finding, launch, parallel_calls, pkg, require


def requirement(package, introduced=None, fixed=None):
    return {"package": package, "range": {"introduced": introduced, "fixed": fixed}}


class Client(StageTwoClient):
    def release(self, ecosystem, package, version, day=0, *, explicit=True, requires=None, **kwargs):
        release = {**pkg(ecosystem, package, version), "day": day}
        body = release.copy()
        if not explicit:
            del body["ecosystem"]
        if requires is not None:
            body["requires"] = requires
        return self.expect("POST", "/releases", caller="feed", body=body, status=201,
                           expected={"release": {**release, "requires": requires or []}}, **kwargs)

    def at(self, day, count=0, overdue=0, exploited=0, risk=0):
        self.expect("GET", "/summary", caller="ops", query={"as_of": day}, expected={
            "day": day, "open_exposures": count, "overdue": overdue,
            "exploited_open": exploited, "risk": risk,
        })

    def deployment_at(self, name, day, *, caller="ops"):
        return self.expect("GET", f"/deployments/{name}", caller=caller,
                           query={"as_of": day}).body["deployment"]
