"""Preflight evidence is re-read when its content changes, even within one file-timestamp tick.

Regression: the verification cache was keyed by (path, mtime, size). A refresh that rewrote the evidence with the same
size inside one timestamp tick was served the previous document, so a successful refresh still failed as STALE.
"""
import json
import os
import tempfile
import unittest
from pathlib import Path

from integration.live_floodgate_transport import load_and_verify_preflight_evidence
from integration.live_project_auth import LiveAuthorizationError, TrustedLocalOperatorBoundary


class PreflightEvidenceCacheTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="pf_cache_")
        self.root = Path(self._tmp.name)
        self.now = 1_900_000_000.0
        self.boundary = TrustedLocalOperatorBoundary(self.root / "operator.key", clock_fn=lambda: self.now)
        self.boundary.ensure_key_initialized()
        self.path = self.root / "preflight_evidence.json"

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _write(self, fetched_at: float) -> None:
        unsigned = {"exact_standard_set_match": True, "fetched_at_epoch": fetched_at, "verified_models": {}}
        doc = dict(unsigned, evidence_hmac_sha256=self.boundary.sign_grant_payload(unsigned))
        self.path.write_text(json.dumps(doc, sort_keys=True), encoding="utf-8")

    def _load(self):
        return load_and_verify_preflight_evidence(self.path, operator_boundary=self.boundary, clock_fn=lambda: self.now)

    def test_same_size_rewrite_in_the_same_tick_is_not_served_from_cache(self) -> None:
        self._write(self.now - 7200.0)  # stale
        with self.assertRaises(LiveAuthorizationError) as ctx:
            self._load()
        self.assertIn("STALE_PREFLIGHT_EVIDENCE", str(ctx.exception))
        st = self.path.stat()

        self._write(self.now - 10.0)  # refreshed: same length, new content
        self.assertEqual(self.path.stat().st_size, st.st_size)
        os.utime(self.path, ns=(st.st_atime_ns, st.st_mtime_ns))  # same timestamp tick
        self.assertEqual(self._load()["fetched_at_epoch"], self.now - 10.0)

    def test_tampered_content_is_still_refused(self) -> None:
        self._write(self.now - 10.0)
        self._load()
        doc = json.loads(self.path.read_text(encoding="utf-8"))
        doc["fetched_at_epoch"] = self.now - 9.0  # changed after signing
        self.path.write_text(json.dumps(doc, sort_keys=True), encoding="utf-8")
        with self.assertRaises(LiveAuthorizationError) as ctx:
            self._load()
        self.assertIn("INVALID_PREFLIGHT_EVIDENCE_SIGNATURE", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
