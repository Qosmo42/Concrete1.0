"""Unit, AEAD Tamper/Reorder Rejection, `mlock` Zero-Wipe, Zero-Access Vault & WebKit JS tests for ClobrShield (ClobrLM v1.2.0)."""
from __future__ import annotations

import json
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

from clobr.clobrshield import (
    SUITE_P256,
    SUITE_X25519,
    ClobrPinnedSecretBuffer,
    ClobrShieldClient,
    ClobrShieldNode,
    ClobrZeroAccessVault,
    benchmark_clobrshield_throughput,
)
from clobr.confidential_chat_ui import CONFIDENTIAL_CHAT_HTML


class TestClobrLMV120Shield(unittest.TestCase):
    def test_dual_suite_e2ee_streaming_and_tamper_rejection(self) -> None:
        node = ClobrShieldNode()
        bundle = node.public_bundle()
        self.assertTrue(bundle["safety_fingerprint"].startswith("CLOBR-"))

        for suite in (SUITE_P256, SUITE_X25519):
            client = ClobrShieldClient(bundle, suite=suite)
            payload = {"messages": [{"role": "user", "content": "Confidential 2T NVMe query"}], "max_tokens": 32}
            env, cstream = client.encrypt_request(payload)
            self.assertNotIn("Confidential", json.dumps(env))

            pt_arena, sess = node.unwrap_request(env)
            try:
                recovered = json.loads(pt_arena.read_bytes().decode("utf-8"))
                self.assertEqual(recovered["messages"][0]["content"], "Confidential 2T NVMe query")
                f0 = sess.encrypt_chunk({"delta": "Hello "}, final=False)
                f1 = sess.encrypt_chunk({"delta": "ClobrShield!"}, final=True)
            finally:
                pt_arena.wipe()
                sess.close()

            with self.assertRaises(RuntimeError):
                _ = pt_arena.read_bytes()

            d0 = cstream.decrypt_chunk(f0)
            self.assertEqual(d0["delta"], "Hello ")

            # Verify sequence-drop / reorder attack is rejected immediately
            forged_seq = dict(f1, seq=99)
            with self.assertRaises(ValueError):
                cstream.decrypt_chunk(forged_seq)

            # Verify final-flag truncation attack is rejected by AEAD AAD check
            forged_non_final = dict(f1, final=False)
            with self.assertRaises(Exception):
                cstream.decrypt_chunk(forged_non_final)

            d1 = cstream.decrypt_chunk(f1)
            self.assertEqual(d1["delta"], "ClobrShield!")

        # Verify request ciphertext tampering increments tamper_rejections
        bad_env, _ = ClobrShieldClient(bundle, suite=SUITE_P256).encrypt_request({"messages": []})
        bad_env["ct"] = "AAAA" + bad_env["ct"][4:]
        with self.assertRaises(ValueError):
            node.unwrap_request(bad_env)
        self.assertGreaterEqual(node.stats["tamper_rejections"], 1)

    def test_zero_access_vault_rejects_plaintext_and_stores_opaque_blobs(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            vault = ClobrZeroAccessVault(Path(td) / "za.sqlite3")
            with self.assertRaises(ValueError):
                vault.put_encrypted_thread({
                    "vault_id": "vid_1234567890abcdef",
                    "thread_id": "t1",
                    "title": "Leaked Plaintext Title",
                    "iv": "AAAAAAAAAAAAAAAA",
                    "ct": "BBBBBBBBBBBBBBBBBBBBBBBB",
                })

            import os
            from clobr.clobrshield import _b64u_enc
            iv = _b64u_enc(os.urandom(12))
            ct = _b64u_enc(os.urandom(48))
            res = vault.put_encrypted_thread({
                "vault_id": "vid_1234567890abcdef",
                "thread_id": "thr_alpha",
                "iv": iv,
                "ct": ct,
            })
            self.assertTrue(res["ok"])
            listed = vault.list_encrypted_threads("vid_1234567890abcdef")
            self.assertEqual(len(listed), 1)
            self.assertEqual(listed[0]["ct"], ct)
            self.assertTrue(vault.delete_encrypted_thread("vid_1234567890abcdef", "thr_alpha"))
            self.assertEqual(vault.list_encrypted_threads("vid_1234567890abcdef"), [])

    def test_hardware_latency_under_2ms_and_webcrypto_ui_syntax(self) -> None:
        bench = benchmark_clobrshield_throughput(iterations=100)
        self.assertTrue(bench["ok"])
        self.assertLess(bench["avg_full_e2ee_roundtrip_ms"], 2.0)

        m = re.search(r"<script>(.*?)</script>", CONFIDENTIAL_CHAT_HTML, flags=re.DOTALL)
        self.assertIsNotNone(m)
        assert m is not None
        jsc = Path("/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc")
        if jsc.is_file():
            with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False) as tf:
                tf.write("function _syntaxCheck() {\n" + m.group(1) + "\n}\n")
                jp = Path(tf.name)
            try:
                proc = subprocess.run([str(jsc), str(jp)], capture_output=True, text=True)
                self.assertEqual(proc.returncode, 0, msg=proc.stderr or proc.stdout)
            finally:
                jp.unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
