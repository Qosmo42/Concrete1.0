"""Smoke test the loopback pilot using invented measurements only."""

import json
from http.client import HTTPConnection

from .__main__ import HOST, ORIGIN, PORT


def post(path, data, token=None):
    headers = {"Content-Type": "application/json", "Origin": ORIGIN, "X-Keyprint": "pilot-v1"}
    if token:
        headers["X-Keyprint-Trial"] = token
    conn = HTTPConnection(HOST, PORT, timeout=5)
    try:
        conn.request("POST", f"/keyprint/{path}", json.dumps(data), headers)
        response = conn.getresponse()
        if response.status not in (200, 201):
            raise RuntimeError(f"{path} returned HTTP {response.status}")
        return json.loads(response.read())
    finally:
        conn.close()


def main():
    result = post("start", {"consent": True})
    token = result["token"]
    try:
        width = len(result["phrase"])
        sample = {"gaps": [140] * (width - 1), "holds": [80] * width, "condition": "baseline"}
        for i in range(result["required"]):
            result = post("sample", {**sample, "step": i}, token)
        if result["enrolled"] != 8:
            raise RuntimeError("Incomplete baseline.")
        for condition, duration, expected in (("usual", 80, "match"), ("guest", 350, "review")):
            sample.update(condition=condition, holds=[duration] * width, step=result["step"])
            result = post("sample", sample, token)
            if result.get("outcome") != expected:
                raise RuntimeError(f"Unexpected {condition} result.")
    finally:
        if post("end", {}, token) != {"deleted": True}:
            raise RuntimeError("Deletion was not confirmed.")
    print("OK  Synthetic enrollment, match, review and deletion completed.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError) as exc:
        raise SystemExit(f"Check failed. Run python -m pilot in another terminal. {exc}") from None
