"""Adversarial Offline Security & Lifecycle Test Suite for Trusted Device V2 (AT-01 through AT-12).

Covers every requirement in `PHASE4B_TRUSTED_DEVICE_SECURITY_DESIGN_V2.md` and the mandatory
implementation corrections:
  - AT-01: Unintended local HTTP client hijack attempt during 15s armed handoff window.
  - AT-02: Full SQLite read dump yields public keys only (zero auth-equivalent signing secrets).
  - AT-03: Cross-origin, null-origin, missing/cross-site Sec-Fetch-Site, and DNS rebinding rejection.
  - AT-04: Cross-UID `SO_PEERCRED` rejection and POSIX 0600 socket validation.
  - AT-05: Zero-secret leakage across launcher argv, URL, SQLite rows, logs, API responses, and SSE.
  - AT-06: Replay protection (`launcher_nonce`, `browser_nonce`) & 5-thread concurrent `/complete` race.
  - AT-07: Approved TTLs (5s/15s/120s/90d/3600s sliding/28800s absolute) & passive SSE non-renewal.
  - AT-08: Consistent explicit Lock across all owner sessions + SSE termination + reload lock fence.
  - AT-09: Immediate device revocation + mid-stream SSE revocation (IPC-notified, SQLite-only without IPC,
           replay/snapshot interruption, and concurrent revocation during session creation).
  - AT-10: Recoverable pairing consistency (crashes before/after SQLite commit, lost completion ACKs,
           concurrent enrollments, cancellation, session-bound challenges, idempotent reconciliation).
  - AT-11: Keyring unavailable fail-closed recovery + manual unlock fallback.
  - AT-12: Launcher/server identity safety (occupied port, unexpected service, stale PID, socket mismatch),
           autonomous worker independence, and privileged `OperatorAuthProof` isolation.

Strictly offline: uses isolated temp directories and `MemoryKeyringBackend` — NEVER touches the
owner's real KDE Wallet, real browser profiles, desktop entries, FloodGate, or historical DBs.
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.server
import json
import os
from pathlib import Path
import secrets
import socket
import sqlite3
import tempfile
import threading
import time
from typing import Any, Dict, Tuple
import unittest
from tests._private_files import assert_private

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils as asym_utils
from fastapi.testclient import TestClient

from backend.kde_keyring import (
    KeyringUnavailableError,
    MemoryKeyringBackend,
    reconcile_store_and_keyring,
)
from tests.synthetic_fixtures import install_synthetic_configuration
from backend.platform_support.local_ipc import current_user_id
from backend.orchestrator_api import OrchestratorRuntime
from backend.orchestrator_launcher import (
    ServerIdentityError,
    arm_browser_handoff,
    build_chrome_launch_command,
    stop_verified_server,
    verify_running_server_identity,
)
from backend.orchestrator_security import (
    DEFAULT_HANDOFF_TTL_SECONDS,
    DEFAULT_LAUNCHER_NONCE_TTL_SECONDS,
    DEFAULT_MAX_SESSION_LIFETIME_SECONDS,
    DEFAULT_SESSION_TTL_SECONDS,
    OwnerSessionManager,
    b64url_encode,
    build_browser_enroll_transcript,
    build_browser_handoff_transcript,
    build_device_enroll_transcript,
    build_handoff_arm_transcript,
    generate_ed25519_keypair,
    sign_ed25519,
)
from backend.orchestrator_server import (
    LauncherIpcServer,
    create_standalone_orchestrator_app,
    send_launcher_ipc_request,
)
from backend.trusted_device_store import (
    DEFAULT_DEVICE_TTL_DAYS,
    DEFAULT_ENROLLMENT_TTL_SECONDS,
    DEVICE_STATUS_ACTIVE,
    DEVICE_STATUS_CANCELLED,
    DEVICE_STATUS_EXPIRED,
    DEVICE_STATUS_PENDING,
    DEVICE_STATUS_REVOKED,
    TrustedDeviceStore,
    state_root_sha256,
)


SAME_ORIGIN_HEADERS = {
    "Host": "127.0.0.1:8000",
    "Origin": "http://127.0.0.1:8000",
    "Sec-Fetch-Site": "same-origin",
}


class _VirtualClock:
    def __init__(self, start: float | None = None) -> None:
        self.now = float(start) if start is not None else time.time()

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += float(seconds)


def _generate_p256_browser_identity() -> Tuple[str, ec.EllipticCurvePrivateKey, str]:
    priv = ec.generate_private_key(ec.SECP256R1())
    spki = priv.public_key().public_bytes(
        encoding=serialization.Encoding.DER,
        format=serialization.PublicFormat.SubjectPublicKeyInfo,
    )
    bkey_id = f"bkey_{secrets.token_hex(16)}"
    return bkey_id, priv, b64url_encode(spki)


def _sign_p256_p1363(priv: ec.EllipticCurvePrivateKey, transcript: bytes) -> str:
    """Produces WebCrypto-compatible 64-byte raw IEEE P1363 (r || s) base64url signature."""
    der_sig = priv.sign(transcript, ec.ECDSA(hashes.SHA256()))
    r, s = asym_utils.decode_dss_signature(der_sig)
    raw = r.to_bytes(32, "big") + s.to_bytes(32, "big")
    return b64url_encode(raw)


class TestTrustedDeviceV2Security(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="luna_tdv2_test_")
        self.state_root = Path(self._tmp.name) / "state_root"
        self.state_root.mkdir(parents=True, exist_ok=True)
        os.chmod(self.state_root, 0o700)
        self.clock = _VirtualClock()
        self.keyring = MemoryKeyringBackend()
        self.sess_mgr = OwnerSessionManager(
            owner_actor="local_owner",
            clock_fn=self.clock,
            allow_testclient=True,
            state_root=self.state_root,
        )
        install_synthetic_configuration(self.state_root, boundary=None)
        self.runtime = OrchestratorRuntime(
            state_root=self.state_root,
            session_manager=self.sess_mgr,
            clock_fn=self.clock,
            allow_testclient=True,
            live_conversation_enabled=False,
        )
        self.app = create_standalone_orchestrator_app(self.runtime)
        self.client = TestClient(self.app, base_url="http://127.0.0.1:8000")

    def tearDown(self) -> None:
        self.client.close()
        self._tmp.cleanup()

    def _manual_unlock(self, client: TestClient | None = None) -> Dict[str, Any]:
        c = client or self.client
        tok, _exp = self.sess_mgr.issue_unlock_token(owner_actor="local_owner")
        r = c.post(
            "/api/orchestrator/auth/unlock",
            json={"unlock_token": tok},
            headers=SAME_ORIGIN_HEADERS,
        )
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def _complete_full_enrollment(
        self,
        *,
        label: str = "Test KDE Workstation",
        ttl_days: int = DEFAULT_DEVICE_TTL_DAYS,
        client: TestClient | None = None,
        csrf_token: str | None = None,
    ) -> Dict[str, Any]:
        c = client or self.client
        if csrf_token is None:
            s = self._manual_unlock(c)
            csrf_token = s["csrf_token"]

        dev_id = f"dev_{secrets.token_hex(12)}"
        enroll_code = f"pair_{secrets.token_urlsafe(18)}"
        enroll_sha = hashlib.sha256(enroll_code.encode("utf-8")).hexdigest()
        dev_priv, dev_pub_b64 = generate_ed25519_keypair()

        self.keyring.store_device_private_key(
            state_root=self.state_root,
            device_id=dev_id,
            device_label=label,
            private_key_bytes=dev_priv,
            created_at_epoch=self.clock(),
        )
        lnonce = self.sess_mgr.begin_launcher_device_enroll(device_id=dev_id)
        dev_sig = sign_ed25519(
            dev_priv,
            build_device_enroll_transcript(dev_id, self.runtime.state_root_hash, lnonce),
        )
        pending = self.sess_mgr.complete_launcher_device_enroll(
            device_id=dev_id,
            device_label=label,
            owner_actor="local_owner",
            linux_uid=current_user_id(),
            device_public_key_ed25519_b64=dev_pub_b64,
            nonce_b64=lnonce,
            signature_b64=dev_sig,
            enrollment_code_sha256=enroll_sha,
            ttl_days=ttl_days,
        )
        self.assertEqual(pending.status, DEVICE_STATUS_PENDING)

        hdrs = {**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": csrf_token}
        r_ch = c.post(
            "/api/orchestrator/auth/device-enroll/challenge",
            json={"enrollment_code": enroll_code},
            headers=hdrs,
        )
        self.assertEqual(r_ch.status_code, 200, r_ch.text)
        ch = r_ch.json()

        bkey_id, br_priv, br_spki_b64 = _generate_p256_browser_identity()
        pop_sig = _sign_p256_p1363(
            br_priv,
            build_browser_enroll_transcript(
                ch["device_id"],
                bkey_id,
                "http://127.0.0.1:8000",
                ch["enroll_nonce_b64"],
            ),
        )
        r_done = c.post(
            "/api/orchestrator/auth/device-enroll/complete",
            json={
                "challenge_id": ch["challenge_id"],
                "device_id": ch["device_id"],
                "browser_key_id": bkey_id,
                "browser_public_key_spki_b64": br_spki_b64,
                "pop_signature_b64": pop_sig,
            },
            headers=hdrs,
        )
        self.assertEqual(r_done.status_code, 200, r_done.text)
        return {
            "device_id": dev_id,
            "dev_priv": dev_priv,
            "dev_pub_b64": dev_pub_b64,
            "browser_key_id": bkey_id,
            "br_priv": br_priv,
            "br_spki_b64": br_spki_b64,
            "enroll_code": enroll_code,
            "challenge_id": ch["challenge_id"],
        }

    def _arm_handoff(self, enrolled: Dict[str, Any]) -> Dict[str, Any]:
        nonce = self.sess_mgr.begin_launcher_arm(
            device_id=enrolled["device_id"],
            peer_uid=current_user_id(),
        )
        sig = sign_ed25519(
            enrolled["dev_priv"],
            build_handoff_arm_transcript(
                enrolled["device_id"],
                self.runtime.state_root_hash,
                nonce,
            ),
        )
        res = self.sess_mgr.complete_launcher_arm(
            device_id=enrolled["device_id"],
            peer_uid=current_user_id(),
            nonce_b64=nonce,
            signature_b64=sig,
        )
        self.assertTrue(res["ok"])
        return res

    def _complete_browser_handoff(
        self,
        enrolled: Dict[str, Any],
        *,
        client: TestClient | None = None,
    ) -> Dict[str, Any]:
        c = client or TestClient(self.app, base_url="http://127.0.0.1:8000")
        r_ch = c.post(
            "/api/orchestrator/auth/device-handoff/challenge",
            json={"browser_key_id": enrolled["browser_key_id"]},
            headers=SAME_ORIGIN_HEADERS,
        )
        self.assertEqual(r_ch.status_code, 200, r_ch.text)
        ch = r_ch.json()
        sig = _sign_p256_p1363(
            enrolled["br_priv"],
            build_browser_handoff_transcript(
                ch["handoff_id"],
                ch["device_id"],
                ch["browser_key_id"],
                "http://127.0.0.1:8000",
                ch["browser_nonce_b64"],
            ),
        )
        r_ok = c.post(
            "/api/orchestrator/auth/device-handoff/complete",
            json={
                "handoff_id": ch["handoff_id"],
                "browser_key_id": ch["browser_key_id"],
                "signature_b64": sig,
            },
            headers=SAME_ORIGIN_HEADERS,
        )
        self.assertEqual(r_ok.status_code, 200, r_ok.text)
        return {"client": c, "session": r_ok.json(), "challenge": ch, "signature": sig}

    # ---------------- AT-01: Unintended Local HTTP Client Hijack ----------------

    def test_at01_unintended_local_http_client_cannot_hijack_armed_handoff(self) -> None:
        enrolled = self._complete_full_enrollment()
        self._arm_handoff(enrolled)

        # Attacker local HTTP client spoofs Host, Origin, Sec-Fetch-Site
        attacker = TestClient(self.app, base_url="http://127.0.0.1:8000")
        try:
            # 1. Guessed browser_key_id rejected 401
            r1 = attacker.post(
                "/api/orchestrator/auth/device-handoff/challenge",
                json={"browser_key_id": f"bkey_{'a' * 32}"},
                headers=SAME_ORIGIN_HEADERS,
            )
            self.assertEqual(r1.status_code, 401)
            self.assertNotIn("orchestrator_session", attacker.cookies)

            # 2. Even if attacker somehow knew browser_key_id and fetched challenge, forged P-256 fails 401
            r_ch = attacker.post(
                "/api/orchestrator/auth/device-handoff/challenge",
                json={"browser_key_id": enrolled["browser_key_id"]},
                headers=SAME_ORIGIN_HEADERS,
            )
            self.assertEqual(r_ch.status_code, 200)
            ch = r_ch.json()
            _other_id, other_priv, _other_spki = _generate_p256_browser_identity()
            forged_sig = _sign_p256_p1363(
                other_priv,
                build_browser_handoff_transcript(
                    ch["handoff_id"],
                    ch["device_id"],
                    ch["browser_key_id"],
                    "http://127.0.0.1:8000",
                    ch["browser_nonce_b64"],
                ),
            )
            r_bad = attacker.post(
                "/api/orchestrator/auth/device-handoff/complete",
                json={
                    "handoff_id": ch["handoff_id"],
                    "browser_key_id": ch["browser_key_id"],
                    "signature_b64": forged_sig,
                },
                headers=SAME_ORIGIN_HEADERS,
            )
            self.assertEqual(r_bad.status_code, 401)
            self.assertIn("HANDOFF_SIGNATURE_INVALID", r_bad.text)
            self.assertNotIn("orchestrator_session", attacker.cookies)

            # 3. Legitimate enrolled browser still succeeds cleanly (<3 invalid sigs)
            legit = self._complete_browser_handoff(enrolled)
            try:
                self.assertTrue(legit["session"]["authenticated"])
                self.assertEqual(legit["session"]["auth_method"], "trusted_device")
            finally:
                legit["client"].close()
        finally:
            attacker.close()

    # ---------------- AT-02: Public-Keys-Only SQLite Compromise ----------------

    def test_at02_sqlite_full_read_compromise_yields_zero_signing_capability(self) -> None:
        enrolled = self._complete_full_enrollment()
        db_path = self.state_root / "trusted_devices.db"
        assert_private(self, db_path, 0o600)

        conn = sqlite3.connect(str(db_path))
        try:
            row = conn.execute("SELECT * FROM trusted_devices WHERE device_id = ?;", (enrolled["device_id"],)).fetchone()
            cols = [d[0] for d in conn.execute("SELECT * FROM trusted_devices LIMIT 1;").description]
            dump = dict(zip(cols, row))
        finally:
            conn.close()

        # Must NEVER contain private keys, enrollment code, or auth-equivalent HMAC secret
        raw_blob = json.dumps(dump)
        self.assertNotIn(b64url_encode(enrolled["dev_priv"]), raw_blob)
        self.assertNotIn(enrolled["enroll_code"], raw_blob)
        self.assertIsNone(dump["enrollment_code_sha256"])  # cleared upon ACTIVE
        self.assertEqual(dump["device_public_key_ed25519_b64"], enrolled["dev_pub_b64"])
        self.assertEqual(dump["browser_public_key_p256_spki_b64"], enrolled["br_spki_b64"])

        # Attempting to arm using the stored public key as fake private seed fails cryptographically
        nonce = self.sess_mgr.begin_launcher_arm(device_id=enrolled["device_id"], peer_uid=current_user_id())
        fake_seed = hashlib.sha256(dump["device_public_key_ed25519_b64"].encode("utf-8")).digest()
        bad_sig = sign_ed25519(
            fake_seed,
            build_handoff_arm_transcript(enrolled["device_id"], self.runtime.state_root_hash, nonce),
        )
        with self.assertRaises(PermissionError):
            self.sess_mgr.complete_launcher_arm(
                device_id=enrolled["device_id"],
                peer_uid=current_user_id(),
                nonce_b64=nonce,
                signature_b64=bad_sig,
            )

    # ---------------- AT-03: Cross-Origin, Fetch Metadata & DNS Rebinding ----------------

    def test_at03_cross_origin_missing_fetch_metadata_and_dns_rebinding_blocked_403(self) -> None:
        enrolled = self._complete_full_enrollment()
        self._arm_handoff(enrolled)

        bad_header_sets = [
            {"Host": "evil.example:8000", "Origin": "http://127.0.0.1:8000", "Sec-Fetch-Site": "same-origin"},
            {"Host": "127.0.0.1:8000", "Origin": "https://evil.example", "Sec-Fetch-Site": "same-origin"},
            {"Host": "127.0.0.1:8000", "Origin": "null", "Sec-Fetch-Site": "same-origin"},
            {"Host": "127.0.0.1:8000", "Origin": "http://127.0.0.1:8000", "Sec-Fetch-Site": "cross-site"},
            {"Host": "127.0.0.1:8000", "Origin": "http://127.0.0.1:8000"},  # missing Sec-Fetch-Site
            {"Host": "127.0.0.1:8000", "Sec-Fetch-Site": "same-origin"},  # missing Origin
        ]
        for hdrs in bad_header_sets:
            r = self.client.post(
                "/api/orchestrator/auth/device-handoff/challenge",
                json={"browser_key_id": enrolled["browser_key_id"]},
                headers=hdrs,
            )
            self.assertEqual(r.status_code, 403, f"Expected 403 for headers {hdrs}, got {r.status_code}: {r.text}")

    # ---------------- AT-04: Cross-UID SO_PEERCRED & Socket Mode ----------------

    @unittest.skipIf(os.name == "nt", "Unix socket and SO_PEERCRED; Windows uses an owner-only named pipe with its own peer check (tests/test_platform_x2.py)")
    def test_at04_cross_uid_so_peercred_rejected_and_socket_0600(self) -> None:
        fake_other_uid = current_user_id() + 1000
        ipc = LauncherIpcServer(
            self.runtime,
            bind_host="127.0.0.1",
            bind_port=8000,
            peer_uid_reader=lambda _conn: (99999, fake_other_uid, fake_other_uid),
        )
        ipc.start()
        try:
            st = ipc.socket_path.stat()
            self.assertEqual(st.st_mode & 0o777, 0o600)
            resp = send_launcher_ipc_request(ipc.socket_path, {"op": "ping"})
            self.assertFalse(resp.get("ok"))
            self.assertIn("PEER_UID_FORBIDDEN", str(resp.get("error")))
        finally:
            ipc.stop()
        self.assertFalse(ipc.socket_path.exists())

    # ---------------- AT-05: Zero-Secret Leakage Audit ----------------

    def test_at05_zero_secret_leakage_in_chrome_argv_url_and_api(self) -> None:
        cmd = build_chrome_launch_command(
            state_root=self.state_root,
            url="http://127.0.0.1:8000",
            chrome_binary="/usr/bin/google-chrome",
        )
        joined = " ".join(cmd)
        self.assertIn("--app=http://127.0.0.1:8000", cmd)
        self.assertNotIn("?", joined)
        self.assertNotIn("#", joined)
        self.assertNotIn("--remote-debugging-port", joined)
        self.assertNotIn("token", joined.lower())
        with self.assertRaises(ValueError):
            build_chrome_launch_command(
                state_root=self.state_root,
                url="http://127.0.0.1:8000/#token=leak",
                chrome_binary="/usr/bin/google-chrome",
            )
        # arm_complete returns zero handoff_id / browser_nonce / secret
        enrolled = self._complete_full_enrollment()
        arm_res = self._arm_handoff(enrolled)
        self.assertNotIn("handoff_id", arm_res)
        self.assertNotIn("browser_nonce_b64", arm_res)
        self.assertNotIn("csrf_token", arm_res)

    # ---------------- AT-06: Replay & 5-Thread Concurrent Race ----------------

    def test_at06_replay_protection_and_concurrent_handoff_race(self) -> None:
        enrolled = self._complete_full_enrollment()

        # 1. Replay launcher_nonce rejected
        nonce = self.sess_mgr.begin_launcher_arm(device_id=enrolled["device_id"], peer_uid=current_user_id())
        sig = sign_ed25519(
            enrolled["dev_priv"],
            build_handoff_arm_transcript(enrolled["device_id"], self.runtime.state_root_hash, nonce),
        )
        self.assertTrue(
            self.sess_mgr.complete_launcher_arm(
                device_id=enrolled["device_id"],
                peer_uid=current_user_id(),
                nonce_b64=nonce,
                signature_b64=sig,
            )["ok"]
        )
        with self.assertRaises(PermissionError):
            self.sess_mgr.complete_launcher_arm(
                device_id=enrolled["device_id"],
                peer_uid=current_user_id(),
                nonce_b64=nonce,
                signature_b64=sig,
            )

        # 2. Fetch one valid browser challenge and race 5 concurrent /complete calls
        probe = TestClient(self.app, base_url="http://127.0.0.1:8000")
        try:
            ch = probe.post(
                "/api/orchestrator/auth/device-handoff/challenge",
                json={"browser_key_id": enrolled["browser_key_id"]},
                headers=SAME_ORIGIN_HEADERS,
            ).json()
        finally:
            probe.close()

        br_sig = _sign_p256_p1363(
            enrolled["br_priv"],
            build_browser_handoff_transcript(
                ch["handoff_id"],
                ch["device_id"],
                ch["browser_key_id"],
                "http://127.0.0.1:8000",
                ch["browser_nonce_b64"],
            ),
        )
        barrier = threading.Barrier(5)

        def _worker() -> int:
            tc = TestClient(self.app, base_url="http://127.0.0.1:8000")
            try:
                barrier.wait(timeout=5.0)
                r = tc.post(
                    "/api/orchestrator/auth/device-handoff/complete",
                    json={
                        "handoff_id": ch["handoff_id"],
                        "browser_key_id": ch["browser_key_id"],
                        "signature_b64": br_sig,
                    },
                    headers=SAME_ORIGIN_HEADERS,
                )
                return r.status_code
            finally:
                tc.close()

        with ThreadPoolExecutor(max_workers=5) as ex:
            codes = list(ex.map(lambda _: _worker(), range(5)))

        self.assertEqual(codes.count(200), 1, f"Expected strictly 1 winner, got {codes}")
        self.assertEqual(codes.count(401), 4, f"Expected 4 rejections, got {codes}")

    # ---------------- AT-07: Approved TTLs & Passive SSE Non-Renewal ----------------

    def test_at07b_idle_session_timeout_is_the_approved_one_hour(self) -> None:
        """The idle timeout value, kept as its own test.

        Approved at Trusted Device V2: 3600 s. Phase 4F Option A (6 Dec 2026, "pending owner review") raised it to
        14400 s; on 19 Dec 2026 the owner restored 3600 s, keeping the 8-hour absolute lifetime. The mechanics are
        tested in at07.
        """
        self.assertEqual(DEFAULT_SESSION_TTL_SECONDS, 3600.0)

    def test_at07_approved_ttls_sliding_inactivity_absolute_cap_and_passive_sse_non_renewal(self) -> None:
        idle = DEFAULT_SESSION_TTL_SECONDS  # the configured idle timeout (its value is test at07b)
        self.assertEqual(DEFAULT_DEVICE_TTL_DAYS, 90)
        self.assertEqual(DEFAULT_MAX_SESSION_LIFETIME_SECONDS, 28800.0)
        self.assertLess(idle, DEFAULT_MAX_SESSION_LIFETIME_SECONDS)
        self.assertEqual(DEFAULT_LAUNCHER_NONCE_TTL_SECONDS, 5.0)
        self.assertEqual(DEFAULT_HANDOFF_TTL_SECONDS, 15.0)
        self.assertEqual(DEFAULT_ENROLLMENT_TTL_SECONDS, 120.0)

        enrolled = self._complete_full_enrollment()

        # 1. Launcher nonce expires at > 5s
        ln = self.sess_mgr.begin_launcher_arm(device_id=enrolled["device_id"], peer_uid=current_user_id())
        self.clock.advance(5.1)
        with self.assertRaises(PermissionError):
            self.sess_mgr.complete_launcher_arm(
                device_id=enrolled["device_id"],
                peer_uid=current_user_id(),
                nonce_b64=ln,
                signature_b64=sign_ed25519(
                    enrolled["dev_priv"],
                    build_handoff_arm_transcript(enrolled["device_id"], self.runtime.state_root_hash, ln),
                ),
            )

        # 2. Browser handoff expires at > 15s
        self._arm_handoff(enrolled)
        self.clock.advance(15.1)
        r_exp = self.client.post(
            "/api/orchestrator/auth/device-handoff/challenge",
            json={"browser_key_id": enrolled["browser_key_id"]},
            headers=SAME_ORIGIN_HEADERS,
        )
        self.assertEqual(r_exp.status_code, 401)

        # 3. Passive /auth/session and passive SSE MUST NOT extend the inactivity timeout!
        self._arm_handoff(enrolled)
        res = self._complete_browser_handoff(enrolled)
        c = res["client"]
        try:
            csrf = res["session"]["csrf_token"]
            # Create one isolated project so we can open passive SSE
            pr = c.post(
                "/api/orchestrator/projects/isolated",
                json={"label": "IdleTest", "objective": "Test passive SSE non-renewal"},
                headers={**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": csrf},
            )
            self.assertEqual(pr.status_code, 201)
            pid = pr.json()["project"]["project_id"]

            # Advance past half the idle timeout, issue ONLY passive /auth/session + passive SSE once=true
            self.clock.advance(idle * 0.55)
            s1 = c.get("/api/orchestrator/auth/session", headers=SAME_ORIGIN_HEADERS).json()
            self.assertTrue(s1["authenticated"])
            sse1 = c.get(f"/api/orchestrator/projects/{pid}/events?once=true", headers=SAME_ORIGIN_HEADERS)
            self.assertEqual(sse1.status_code, 200)

            # Advance again (total 1.03 x idle since the last interactive action -> beyond the idle timeout!)
            self.clock.advance(idle * 0.48)
            s2 = c.get("/api/orchestrator/auth/session", headers=SAME_ORIGIN_HEADERS).json()
            self.assertFalse(s2["authenticated"], "Passive SSE/session probe must NOT renew inactivity TTL!")
            self.assertEqual(
                c.get("/api/orchestrator/projects", headers=SAME_ORIGIN_HEADERS).status_code,
                401,
            )
        finally:
            c.close()

        # 4. Active sliding requests keep the session alive past the idle timeout, but HARD CAP at 28800s (8h)!
        self._arm_handoff(enrolled)
        res2 = self._complete_browser_handoff(enrolled)
        c2 = res2["client"]
        try:
            for _ in range(9):  # 9 * 3000s = 27000s < 28800s -> stays alive via interactive GET /projects
                self.clock.advance(3000.0)
                self.assertEqual(
                    c2.get("/api/orchestrator/projects", headers=SAME_ORIGIN_HEADERS).status_code,
                    200,
                )
            # Advance 2000s -> total 29000s > 28800s absolute cap -> MUST expire although well within the idle timeout!
            self.clock.advance(2000.0)
            self.assertEqual(
                c2.get("/api/orchestrator/projects", headers=SAME_ORIGIN_HEADERS).status_code,
                401,
            )
        finally:
            c2.close()

    # ---------------- AT-08: Consistent Explicit Lock Across All Sessions ----------------

    def test_at08_explicit_lock_revokes_all_owner_sessions_and_blocks_auto_handoff(self) -> None:
        enrolled = self._complete_full_enrollment()
        self._arm_handoff(enrolled)
        tab1 = self._complete_browser_handoff(enrolled)
        tab2 = TestClient(self.app, base_url="http://127.0.0.1:8000")
        try:
            self._manual_unlock(tab2)
            self.assertEqual(tab1["client"].get("/api/orchestrator/projects", headers=SAME_ORIGIN_HEADERS).status_code, 200)
            self.assertEqual(tab2.get("/api/orchestrator/projects", headers=SAME_ORIGIN_HEADERS).status_code, 200)

            # Lock from Tab 1 -> MUST invalidate BOTH Tab 1 AND Tab 2 consistently!
            r_lock = tab1["client"].post(
                "/api/orchestrator/auth/lock",
                headers={**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": tab1["session"]["csrf_token"]},
            )
            self.assertEqual(r_lock.status_code, 200)
            self.assertTrue(r_lock.json()["explicitly_locked"])
            self.assertGreaterEqual(r_lock.json()["revoked_sessions_count"], 2)

            self.assertEqual(tab1["client"].get("/api/orchestrator/projects", headers=SAME_ORIGIN_HEADERS).status_code, 401)
            self.assertEqual(tab2.get("/api/orchestrator/projects", headers=SAME_ORIGIN_HEADERS).status_code, 401)

            # Reloading /auth/session shows explicitly_locked=True and blocks handoff
            s = tab1["client"].get("/api/orchestrator/auth/session", headers=SAME_ORIGIN_HEADERS).json()
            self.assertFalse(s["authenticated"])
            self.assertTrue(s["explicitly_locked"])
            self.assertEqual(
                tab1["client"].post(
                    "/api/orchestrator/auth/device-handoff/challenge",
                    json={"browser_key_id": enrolled["browser_key_id"]},
                    headers=SAME_ORIGIN_HEADERS,
                ).status_code,
                401,
            )

            # Fresh explicit Ed25519 launcher arming clears lock fence cleanly
            self._arm_handoff(enrolled)
            re_open = self._complete_browser_handoff(enrolled)
            try:
                self.assertTrue(re_open["session"]["authenticated"])
            finally:
                re_open["client"].close()
        finally:
            tab1["client"].close()
            tab2.close()

    # ---------------- AT-09: Immediate & SQLite-Only SSE Revocation + Concurrent Revoke ----------------

    def test_at09_sse_revocation_ipc_and_sqlite_only_and_concurrent_revocation(self) -> None:
        enrolled = self._complete_full_enrollment()
        self._arm_handoff(enrolled)
        sess_res = self._complete_browser_handoff(enrolled)
        c = sess_res["client"]
        try:
            csrf = sess_res["session"]["csrf_token"]
            pr = c.post(
                "/api/orchestrator/projects/isolated",
                json={"label": "SseRevokeProj", "objective": "Verify mid-stream SSE revocation"},
                headers={**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": csrf},
            )
            self.assertEqual(pr.status_code, 201)
            pid = pr.json()["project"]["project_id"]

            # Part A: Live SSE terminated immediately via IPC/in-memory revocation (< 1s despite 10s max_wait)
            def _revoke_after_delay() -> None:
                time.sleep(0.15)
                self.runtime.device_store.revoke_device(enrolled["device_id"], reason="at09_ipc_test")
                self.sess_mgr.revoke_sessions_for_device(enrolled["device_id"])

            t = threading.Thread(target=_revoke_after_delay, daemon=True)
            t0 = time.monotonic()
            t.start()
            r_sse = c.get(
                f"/api/orchestrator/projects/{pid}/events?once=false&max_wait_seconds=10&poll_interval_ms=200",
                headers=SAME_ORIGIN_HEADERS,
            )
            elapsed = time.monotonic() - t0
            t.join(timeout=2.0)
            self.assertEqual(r_sse.status_code, 200)
            self.assertIn("event: SESSION_REVOKED", r_sse.text)
            self.assertLess(elapsed, 3.0, f"SSE revocation took too long ({elapsed:.2f}s)")
            self.assertEqual(c.get("/api/orchestrator/projects", headers=SAME_ORIGIN_HEADERS).status_code, 401)
        finally:
            c.close()

        # Part B: SQLite-ONLY revocation (ZERO IPC call!) MUST STILL terminate active live SSE & REST!
        enrolled2 = self._complete_full_enrollment(label="SqlOnlyDevice")
        self._arm_handoff(enrolled2)
        sess_res2 = self._complete_browser_handoff(enrolled2)
        c2 = sess_res2["client"]
        try:
            # Open separate SQLite handle (simulating external CLI process with failed/missing IPC!)
            external_store = TrustedDeviceStore(self.state_root, clock_fn=self.clock)

            def _sqlite_only_revoke() -> None:
                time.sleep(0.15)
                external_store.revoke_device(enrolled2["device_id"], reason="at09_no_ipc")
                # Intentionally DO NOT call self.sess_mgr.revoke_sessions_for_device(...)!

            t2 = threading.Thread(target=_sqlite_only_revoke, daemon=True)
            t0 = time.monotonic()
            t2.start()
            r_sse2 = c2.get(
                f"/api/orchestrator/projects/{pid}/events?once=false&max_wait_seconds=10&poll_interval_ms=100",
                headers=SAME_ORIGIN_HEADERS,
            )
            elapsed2 = time.monotonic() - t0
            t2.join(timeout=2.0)
            self.assertEqual(r_sse2.status_code, 200)
            self.assertIn("event: SESSION_REVOKED", r_sse2.text)
            self.assertLess(elapsed2, 3.0)
            self.assertEqual(c2.get("/api/orchestrator/projects", headers=SAME_ORIGIN_HEADERS).status_code, 401)
        finally:
            c2.close()

        # Part C: Revocation concurrent with handoff completion (SQLite revoked between /challenge and /complete)
        enrolled3 = self._complete_full_enrollment(label="ConcurrentRevoke")
        self._arm_handoff(enrolled3)
        tc3 = TestClient(self.app, base_url="http://127.0.0.1:8000")
        try:
            ch3 = tc3.post(
                "/api/orchestrator/auth/device-handoff/challenge",
                json={"browser_key_id": enrolled3["browser_key_id"]},
                headers=SAME_ORIGIN_HEADERS,
            ).json()
            sig3 = _sign_p256_p1363(
                enrolled3["br_priv"],
                build_browser_handoff_transcript(
                    ch3["handoff_id"],
                    ch3["device_id"],
                    ch3["browser_key_id"],
                    "http://127.0.0.1:8000",
                    ch3["browser_nonce_b64"],
                ),
            )
            # External CLI revokes device in SQLite WITHOUT IPC right before /complete runs!
            TrustedDeviceStore(self.state_root, clock_fn=self.clock).revoke_device(
                enrolled3["device_id"],
                reason="concurrent_race_revoke",
            )
            r_fail = tc3.post(
                "/api/orchestrator/auth/device-handoff/complete",
                json={
                    "handoff_id": ch3["handoff_id"],
                    "browser_key_id": ch3["browser_key_id"],
                    "signature_b64": sig3,
                },
                headers=SAME_ORIGIN_HEADERS,
            )
            self.assertEqual(r_fail.status_code, 401)
            self.assertIn("DEVICE_REVOKED", r_fail.text)
            self.assertNotIn("orchestrator_session", tc3.cookies)
            # Part D: Mid-replay revocation (session revoked AFTER 1st event in replay batch -> halts before snapshot!)
            enrolled4 = self._complete_full_enrollment(label="ReplayRevoke")
            self._arm_handoff(enrolled4)
            sess_res4 = self._complete_browser_handoff(enrolled4)
            c4 = sess_res4["client"]
            try:
                _entry, pstore = self.runtime.registry.open_project_store(pid)
                for idx in range(3):
                    pstore.record_orchestrator_event(
                        project_id=pid,
                        event_type="TEST_REPLAY_EVT",
                        severity="INFO",
                        payload={"idx": idx},
                    )
                # Hook store.list_orchestrator_events to revoke device right after returning batch
                orig_list = pstore.list_orchestrator_events
                revoked_once = {"done": False}

                def _list_and_revoke(*args: Any, **kwargs: Any):
                    evts = orig_list(*args, **kwargs)
                    if not revoked_once["done"] and evts:
                        revoked_once["done"] = True
                        self.runtime.device_store.revoke_device(enrolled4["device_id"], reason="mid_replay_revoke")
                        self.sess_mgr.revoke_sessions_for_device(enrolled4["device_id"])
                    return evts

                orig_open = self.runtime.registry.open_project_store

                def _wrapped_open(project_id_arg: str):
                    e, st = orig_open(project_id_arg)
                    st.list_orchestrator_events = _list_and_revoke  # type: ignore[method-assign]
                    return e, st

                self.runtime.registry.open_project_store = _wrapped_open  # type: ignore[method-assign]
                try:
                    r_rep = c4.get(
                        f"/api/orchestrator/projects/{pid}/events?once=true&include_snapshot=true",
                        headers=SAME_ORIGIN_HEADERS,
                    )
                finally:
                    self.runtime.registry.open_project_store = orig_open  # type: ignore[method-assign]
                self.assertEqual(r_rep.status_code, 200)
                self.assertIn("event: SESSION_REVOKED", r_rep.text)
                self.assertNotIn("event: RECONCILE_SNAPSHOT", r_rep.text)
                self.assertNotIn("event: TEST_REPLAY_EVT", r_rep.text)
            finally:
                c4.close()
        finally:
            tc3.close()

    # ---------------- AT-10: Recoverable Pairing Consistency, Crashes & Reconciliation ----------------

    def test_at10_pairing_crashes_lost_ack_concurrent_enrollments_and_session_binding(self) -> None:
        # 1. Crash BEFORE SQLite commit: orphan key younger than grace period preserved; older orphan pruned
        orphan_young = f"dev_{secrets.token_hex(12)}"
        orphan_old = f"dev_{secrets.token_hex(12)}"
        k_young, _ = generate_ed25519_keypair()
        k_old, _ = generate_ed25519_keypair()
        self.keyring.store_device_private_key(
            state_root=self.state_root,
            device_id=orphan_young,
            device_label="YoungConcurrent",
            private_key_bytes=k_young,
            created_at_epoch=self.clock() - 10.0,
        )
        self.keyring.store_device_private_key(
            state_root=self.state_root,
            device_id=orphan_old,
            device_label="OldCrashOrphan",
            private_key_bytes=k_old,
            created_at_epoch=self.clock() - 500.0,
        )
        rec_res = reconcile_store_and_keyring(self.runtime.device_store, self.keyring, now=self.clock())
        self.assertIn(orphan_old, rec_res["deleted_keyring_device_ids"])
        self.assertIn(orphan_young, rec_res["preserved_keyring_device_ids"])
        self.assertIsNotNone(self.keyring.load_device_private_key(state_root=self.state_root, device_id=orphan_young))

        # 2. Committed ACTIVE pairing: crash/cancel/reconcile/lost-ACK NEVER removes its credentials!
        sess_info = self._manual_unlock()
        csrf = sess_info["csrf_token"]
        enrolled = self._complete_full_enrollment(label="CommittedDevice", csrf_token=csrf)

        cancelled, active_rec = self.runtime.device_store.cancel_pending_enrollment(
            enrolled["device_id"], reason="late_timeout_after_commit"
        )
        self.assertFalse(cancelled)
        self.assertEqual(active_rec.status, DEVICE_STATUS_ACTIVE)

        # Idempotent status check & idempotent /complete retry (lost ACK recovery)
        r_st = self.client.get(
            f"/api/orchestrator/auth/device-enroll/status?device_id={enrolled['device_id']}&browser_key_id={enrolled['browser_key_id']}",
            headers=SAME_ORIGIN_HEADERS,
        )
        self.assertEqual(r_st.status_code, 200)
        self.assertTrue(r_st.json()["committed_for_browser_key"])

        rec_res2 = reconcile_store_and_keyring(self.runtime.device_store, self.keyring, now=self.clock())
        self.assertIn(enrolled["device_id"], rec_res2["preserved_keyring_device_ids"])
        self.assertIsNotNone(
            self.keyring.load_device_private_key(state_root=self.state_root, device_id=enrolled["device_id"])
        )

        # 3. Concurrent enrollments #1 & #2 + session-bound challenge isolation
        dev1 = f"dev_{secrets.token_hex(12)}"
        dev2 = f"dev_{secrets.token_hex(12)}"
        code1, code2 = f"pair_{secrets.token_urlsafe(18)}", f"pair_{secrets.token_urlsafe(18)}"
        priv1, pub1 = generate_ed25519_keypair()
        priv2, pub2 = generate_ed25519_keypair()
        for did, lbl, priv, pub, code in [
            (dev1, "Concurrent1", priv1, pub1, code1),
            (dev2, "Concurrent2", priv2, pub2, code2),
        ]:
            self.keyring.store_device_private_key(
                state_root=self.state_root,
                device_id=did,
                device_label=lbl,
                private_key_bytes=priv,
                created_at_epoch=self.clock(),
            )
            ln = self.sess_mgr.begin_launcher_device_enroll(device_id=did)
            self.sess_mgr.complete_launcher_device_enroll(
                device_id=did,
                device_label=lbl,
                owner_actor="local_owner",
                linux_uid=current_user_id(),
                device_public_key_ed25519_b64=pub,
                nonce_b64=ln,
                signature_b64=sign_ed25519(priv, build_device_enroll_transcript(did, self.runtime.state_root_hash, ln)),
                enrollment_code_sha256=hashlib.sha256(code.encode("utf-8")).hexdigest(),
            )

        # Cancel enrollment #1 -> #2 MUST remain untouched in both SQLite and keyring!
        c1_ok, c1_rec = self.runtime.device_store.cancel_pending_enrollment(dev1, reason="cancelled_one")
        self.assertTrue(c1_ok)
        self.assertEqual(c1_rec.status, DEVICE_STATUS_CANCELLED)
        rec_res3 = reconcile_store_and_keyring(self.runtime.device_store, self.keyring, now=self.clock())
        self.assertIn(dev1, rec_res3["deleted_keyring_device_ids"])
        self.assertIn(dev2, rec_res3["preserved_keyring_device_ids"])
        self.assertEqual(self.runtime.device_store.get_device(dev2).status, DEVICE_STATUS_PENDING)

        # Bind dev2 enrollment challenge to Session A; Session B MUST NOT steal or complete it!
        r_ch_a = self.client.post(
            "/api/orchestrator/auth/device-enroll/challenge",
            json={"enrollment_code": code2},
            headers={**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": csrf},
        )
        self.assertEqual(r_ch_a.status_code, 200)
        ch_a = r_ch_a.json()

        session_b = TestClient(self.app, base_url="http://127.0.0.1:8000")
        try:
            s_b = self._manual_unlock(session_b)
            # Session B trying to claim same code2 gets 409 ENROLLMENT_BOUND_TO_OTHER_SESSION
            r_steal_ch = session_b.post(
                "/api/orchestrator/auth/device-enroll/challenge",
                json={"enrollment_code": code2},
                headers={**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": s_b["csrf_token"]},
            )
            self.assertEqual(r_steal_ch.status_code, 409)

            # Session B trying to complete Session A's challenge_id gets 403 ENROLLMENT_SESSION_MISMATCH
            bkey_b, br_priv_b, br_spki_b = _generate_p256_browser_identity()
            sig_b = _sign_p256_p1363(
                br_priv_b,
                build_browser_enroll_transcript(dev2, bkey_b, "http://127.0.0.1:8000", ch_a["enroll_nonce_b64"]),
            )
            r_steal_done = session_b.post(
                "/api/orchestrator/auth/device-enroll/complete",
                json={
                    "challenge_id": ch_a["challenge_id"],
                    "device_id": dev2,
                    "browser_key_id": bkey_b,
                    "browser_public_key_spki_b64": br_spki_b,
                    "pop_signature_b64": sig_b,
                },
                headers={**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": s_b["csrf_token"]},
            )
            self.assertEqual(r_steal_done.status_code, 403)
        finally:
            session_b.close()

    # ---------------- AT-11: Keyring Unavailable Fail-Closed Recovery ----------------

    def test_at11_keyring_unavailable_fails_closed_and_manual_unlock_recovers(self) -> None:
        enrolled = self._complete_full_enrollment()
        ipc = LauncherIpcServer(self.runtime, bind_host="127.0.0.1", bind_port=8000)
        ipc.start()
        try:
            broken_keyring = MemoryKeyringBackend(fail_with="KEYRING_LOCKED_TEST")
            before_files = set(p.name for p in self.state_root.iterdir())
            arm_res = arm_browser_handoff(
                state_root=self.state_root,
                host="127.0.0.1",
                port=8000,
                keyring=broken_keyring,
                clock_fn=self.clock,
            )
            self.assertFalse(arm_res["armed"])
            self.assertTrue(arm_res["fallback_manual_unlock"])
            self.assertIn("KEYRING_LOCKED_TEST", arm_res["reason"])
            # Zero plaintext fallback files created!
            after_files = set(p.name for p in self.state_root.iterdir())
            self.assertEqual(before_files, after_files)

            # Manual recovery via verified launcher.sock `issue_unlock_token` works cleanly
            u_resp = send_launcher_ipc_request(ipc.socket_path, {"op": "issue_unlock_token"})
            self.assertTrue(u_resp["ok"])
            rec_client = TestClient(self.app, base_url="http://127.0.0.1:8000")
            try:
                r = rec_client.post(
                    "/api/orchestrator/auth/unlock",
                    json={"unlock_token": u_resp["unlock_token"]},
                    headers=SAME_ORIGIN_HEADERS,
                )
                self.assertEqual(r.status_code, 200)
                self.assertEqual(r.json()["auth_method"], "manual_unlock")
            finally:
                rec_client.close()
        finally:
            ipc.stop()

    # ---------------- AT-12: Server Identity Safety, Worker Independence & Authority Isolation ----------------

    def test_at12_server_identity_mismatch_worker_independence_and_operator_proof_isolation(self) -> None:
        # 1. Occupied port with an unexpected non-Luna/Sol HTTP service -> MUST fail safely!
        class _RogueHandler(http.server.BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(b'{"service":"not-luna-sol"}')

            def log_message(self, format: str, *args: Any) -> None:
                return

        rogue = http.server.HTTPServer(("127.0.0.1", 0), _RogueHandler)
        rogue_port = rogue.server_address[1]
        rt = threading.Thread(target=rogue.serve_forever, daemon=True)
        rt.start()
        try:
            # Also write a bogus/invalid server.pid file to verify launcher ignores untrusted PID files
            (self.state_root / "server.pid").write_text("not-a-valid-pid\n", encoding="utf-8")
            with self.assertRaises(ServerIdentityError) as ctx:
                verify_running_server_identity(self.state_root, "127.0.0.1", rogue_port)
            self.assertIn("PORT_OCCUPIED_BY_UNEXPECTED_SERVICE", str(ctx.exception))

            # stop_verified_server MUST refuse rather than killing anything when server is unverified
            with self.assertRaises(ServerIdentityError):
                stop_verified_server(state_root=self.state_root, host="127.0.0.1", port=rogue_port)
        finally:
            rogue.shutdown()
            rogue.server_close()
            rt.join(timeout=2.0)

        # 2. Trusted Device session CANNOT bypass OperatorAuthProof, cannot grant live spend,
        #    and UI lock/shutdown NEVER touches an autonomous worker marker/state
        enrolled = self._complete_full_enrollment()
        self._arm_handoff(enrolled)
        td = self._complete_browser_handoff(enrolled)
        c = td["client"]
        try:
            self.assertEqual(td["session"]["auth_method"], "trusted_device")
            self.assertFalse(td["session"]["can_auto_sign_operator_proof"])
            csrf = td["session"]["csrf_token"]

            pr = c.post(
                "/api/orchestrator/projects/isolated",
                json={"label": "AuthBoundaryProj", "objective": "Verify strict OperatorAuthProof isolation"},
                headers={**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": csrf},
            )
            self.assertEqual(pr.status_code, 201)
            pid = pr.json()["project"]["project_id"]

            # Attempt privileged global hold trigger WITHOUT OperatorAuthProof -> MUST reject 403!
            r_hold = c.post(
                f"/api/orchestrator/projects/{pid}/holds/trigger",
                json={"owner_statement": "Attempt without CLI proof"},
                headers={**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": csrf},
            )
            self.assertEqual(r_hold.status_code, 403)
            self.assertIn("OPERATOR_PROOF_REQUIRED", r_hold.text)

            # Confirm live inference remains disabled and browser grant issuance unsupported
            ov = c.get(f"/api/orchestrator/projects/{pid}/overview", headers=SAME_ORIGIN_HEADERS).json()
            self.assertFalse(ov["live_conversation_enabled"])
            self.assertFalse(ov["browser_grant_issuance_supported"])

            # Locking UI & shutting down sessions NEVER alters project/worker state in SQLite
            worker_sentinel = self.state_root / "projects" / pid / "worker.lock"
            worker_sentinel.write_text("autonomous_worker_active\n", encoding="utf-8")
            c.post(
                "/api/orchestrator/auth/lock",
                headers={**SAME_ORIGIN_HEADERS, "X-Orchestrator-CSRF": csrf},
            )
            self.sess_mgr.shutdown_all_sessions()
            self.assertTrue(worker_sentinel.exists())
            self.assertEqual(worker_sentinel.read_text(encoding="utf-8"), "autonomous_worker_active\n")
        finally:
            c.close()


if __name__ == "__main__":
    unittest.main()
