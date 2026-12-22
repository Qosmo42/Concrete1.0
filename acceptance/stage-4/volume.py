from durability import load as earlier_fleet_load
from stage4_client import equal, parallel_calls


def load(c):
    earlier_fleet_load(c)
    name = "Unit000"
    scan_days = [179 * index // 299 for index in range(300)]
    per_deployment = 30 * 6

    def summary(day, known=None, *, removed=False):
        count = (sum(scan_day <= day for scan_day in scan_days) - int(removed)) * per_deployment
        overdue = (sum(scan_day < day - 90 for scan_day in scan_days) - int(removed)) * per_deployment
        c.at(day, count, overdue, risk=count * 50 + overdue * 200, known=known)

    # Day 179 is the first request above cutoff 178. The late scan at day 165
    # changes past exposures only in the current knowledge view.
    c.scan(name, 165, [], key="full-volume-late")
    summary(179, removed=True)
    summary(165, 178)
    summary(165, 179, removed=True)
    equal(c.deployment_at(name, 164)["last_scan_day"], 0, "previous scan before late replacement")
    equal(c.deployment_at(name, 165)["last_scan_day"], 165, "historical late replacement at volume")

    def historical_read(index):
        if index % 5 == 0:
            summary(165, 178)
        elif index % 5 == 1:
            summary(165, 179, removed=True)
        elif index % 5 == 2:
            page = c.exposures(as_of=165, known=178, deployment_id=name, limit=500)
            equal([len(page["exposures"]), page["has_more"]], [180, False], "full page before late scan")
        elif index % 5 == 3:
            equal(c.exposures(as_of=165, known=179, deployment_id=name),
                  {"exposures": [], "has_more": False}, "late scan removes one deployment's exposures")
        else:
            page = c.exposures(as_of=165, known=179, ecosystem="wren", limit=500)
            equal([len(page["exposures"]), page["has_more"]], [500, True], "full filtered known page")

    parallel_calls(50, historical_read)
