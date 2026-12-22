"""Recompute elapsed seconds and pooled burst throughput from the Thor trials."""

import json
from pathlib import Path
from statistics import mean

root = Path(__file__).resolve().parents[1] / "results" / "thor"
rows = json.loads((root / "canaries.json").read_text())
print("series config n passed retrieval_s agent_s first_tps next_two_tps all_tps")
for group, config in sorted({(r["group"], r["config"]) for r in rows}):
    runs = [r for r in rows if (r["group"], r["config"]) == (group, config)]

    def rate(first, stop):
        seconds = sum(sum(r["burst_s"][first:stop]) for r in runs)
        return 4 * 256 * (stop - first) * len(runs) / seconds

    print(
        group,
        config,
        len(runs),
        sum(all(r["quality"]) for r in runs),
        *(round(mean(r[key] for r in runs), 3) for key in ("retrieve_s", "agent_s")),
        *(round(rate(a, b), 2) for a, b in ((0, 1), (1, 3), (0, 3))),
    )
for name in ("fa2", "packed", "fa4"):
    r = json.loads((root / f"{name}.json").read_text())
    print(
        name,
        "first_s",
        r["first_request_s"],
        "follow_s",
        r["decode_request_s"],
        "total_s",
        round(r["first_request_s"] + r["decode_request_s"], 2),
    )
