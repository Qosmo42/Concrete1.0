"""Measure 10 real classify + decide requests. Uses only Python standard library.
Usage: python scripts/measure_latency.py --base https://YOUR-PUBLIC-URL --photo photo.jpg
The input MUST be a real JPEG/PNG/WebP. A demo image measures demo latency only.
Writes docs/LATENCY.json and docs/LATENCY.md without photo data or personal identifiers.
Exit code 2 if a request fails. This script does not claim <1.5 s when the measurements say otherwise.
"""
import argparse
import json
import statistics
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--base", required=True)
parser.add_argument("--photo", required=True)
parser.add_argument("--city", default="sample-a")
parser.add_argument("--item", default="cardboard")
parser.add_argument("--attributes", default='{"soiled":true}')
parser.add_argument("--samples", type=int, default=10)
parser.add_argument("--label", default="measured")
args = parser.parse_args()
photo = Path(args.photo).read_bytes()
base = args.base.rstrip("/")
measurements = []


def request(path, data=None, headers=None, method=None):
    req = urllib.request.Request(base + path, data=data, method=method, headers=headers or {})
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.loads(response.read()), response.headers.get("Content-Type", "")


def post_json(path, payload):
    return request(path, json.dumps(payload).encode(), {"Content-Type": "application/json"}, "POST")


try:
    request("/api/health")
    for index in range(args.samples):
        boundary = "----bin-truth-" + uuid.uuid4().hex
        form = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"sample.jpg\"\r\n"
                "Content-Type: image/jpeg\r\n\r\n").encode() + photo + f"\r\n--{boundary}--\r\n".encode()
        start = time.perf_counter()
        classification, content_type = request("/api/classify", form, {"Content-Type": f"multipart/form-data; boundary={boundary}"}, "POST")
        classified = time.perf_counter()
        if "application/json" not in content_type or "predictions" not in classification:
            raise RuntimeError("Unexpected classify response")
        item = classification["predictions"][0]["item"] if not classification["abstain"] else args.item
        decision, _ = post_json("/api/decide", {"municipality": args.city, "item": item, "attributes": json.loads(args.attributes)})
        end = time.perf_counter()
        measurements.append({"sample": index + 1, "classify_ms": round((classified - start) * 1000, 2), "classify_and_decide_ms": round((end - start) * 1000, 2), "abstain": classification["abstain"], "status": decision["status"]})
        print(f"{index + 1:2}/{args.samples}: {measurements[-1]['classify_and_decide_ms']:.2f} ms classify+decide")
except (urllib.error.URLError, TimeoutError, RuntimeError, ValueError) as error:
    print(f"Measurement failed: {error}")
    raise SystemExit(2)

end_to_end = [sample["classify_and_decide_ms"] for sample in measurements]
classify_only = [sample["classify_ms"] for sample in measurements]
summary = {"measured_at_utc": datetime.now(timezone.utc).isoformat(), "base_url": base, "samples": args.samples,
           "label": args.label, "photo_sha256": __import__("hashlib").sha256(photo).hexdigest(),
           "classify_and_decide_median_ms": statistics.median(end_to_end), "classify_and_decide_max_ms": max(end_to_end),
           "classify_median_ms": statistics.median(classify_only), "classify_max_ms": max(classify_only), "measurements": measurements}
(ROOT / "docs").mkdir(exist_ok=True)
(ROOT / "docs" / "LATENCY.json").write_text(json.dumps(summary, indent=2) + "\n")
(ROOT / "docs" / "LATENCY.md").write_text("# API latency\n\n"
    f"Measured on **{summary['measured_at_utc']}** against `{base}` ({args.label}).\n\n"
    "These are server API timings from this measurement machine, **not mobile end-to-end timings** "
    "(camera capture, image preparation, network, UI rendering and cold start are excluded). "
    "A `< 1.5 s` phone target has not been established by this script alone.\n\n"
    "| Measure | Median | Maximum |\n| --- | ---: | ---: |\n"
    f"| Classify | {summary['classify_median_ms']:.2f} ms | {summary['classify_max_ms']:.2f} ms |\n"
    f"| Classify + decide | {summary['classify_and_decide_median_ms']:.2f} ms | {summary['classify_and_decide_max_ms']:.2f} ms |\n\n"
    f"**{args.samples} requests**; photo fingerprint `{summary['photo_sha256'][:12]}…`; sample city `{args.city}`. "
    "The public build is illustrative, so this does **not** measure ONNX inference. "
    "Run the same script after the frozen ONNX adapter is connected.\n")
print(json.dumps({key: value for key, value in summary.items() if key != "measurements"}, indent=2))
