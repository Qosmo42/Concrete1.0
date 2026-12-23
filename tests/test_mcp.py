#!/usr/bin/env python3
"""Tests for the JV Passport MCP server.

Protocol + issuance/status tests run against the stdio server with
the passport HTTP layer mocked (no network, no live issuance).
Directory parsing is exercised through the same mock. Live checks
(directory + one labeled smoke issuance) are done separately against
the hosted endpoint — see the house build log.

Run: python3 tests/test_mcp.py
"""
import base64
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import jv_passport as jp  # noqa: E402
import jv_passport_mcp as mcp  # noqa: E402

FAILURES = []


def check(name, cond):
    print(("PASS " if cond else "FAIL ") + name)
    if not cond:
        FAILURES.append(name)


PUBKEY = base64.b64encode(bytes(range(32))).decode()

PENDING_PAYLOAD = {
    "type": "JV_PASSPORT_PAYLOAD", "spec_version": "1.0.0",
    "payload_id": "jvpay_TEST", "payload_version": 1,
    "operator_id": "mock-operator-1",
    "membership_state": "pending_consent_verification",
    "credential": {"credential_type": "JV_OPERATOR_PASSPORT",
                   "credential_status": "pending_countersign",
                   "status": "pending_consent", "authorization": None},
    "pending_term": {"term_index": 1, "state": "pending_first_touch",
                     "started_at": None, "ends_at": None, "settled": False},
    "register_receipts": [{"event_type": "pending_issued", "index": 50,
                           "leaf_hash": "d" * 64}],
}
DIRECTORY = {
    "type": "JV_SERVICE_DIRECTORY", "directory_version": "2026-12-20.1",
    "edition": "public", "entry_count": 1,
    "entries": [{"id": "consent-register", "name": "Consent Register"}],
}


def fake_request(method, path, body=None):
    if path == "/passport/v1/pending-issue":
        assert body["operator_id"] == "mock-operator-1"
        return 201, {"payload": dict(PENDING_PAYLOAD),
                     "subject_hash": "e" * 64,
                     "register_receipt": {"register": {"index": 50,
                                                       "leaf_hash": "d" * 64}}}
    if path.startswith("/passport/v1/payload/"):
        return 200, {"payload": dict(PENDING_PAYLOAD), "valid": True,
                     "validation": "ok"}
    if path == "/.well-known/jv-service-directory.json":
        return 200, dict(DIRECTORY)
    raise AssertionError(path)


jp._request = fake_request

# --- protocol -------------------------------------------------------------
r = mcp.handle({"jsonrpc": "2.0", "id": 1, "method": "initialize",
                "params": {"protocolVersion": "2025-06-18"}})
check("initialize", r["result"]["serverInfo"]["name"] == "jv-passport")
r = mcp.handle({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})
names = [t["name"] for t in r["result"]["tools"]]
check("tools/list has exactly the 3 tools",
      names == ["request_pending_passport", "get_passport_status",
                "get_service_directory"])

# --- issuance (mocked) ------------------------------------------------------
r = mcp.handle({"jsonrpc": "2.0", "id": 3, "method": "tools/call",
                "params": {"name": "request_pending_passport",
                           "arguments": {"operator_id": "mock-operator-1",
                                         "operator_public_key": PUBKEY,
                                         "door": "mcp_smoke",
                                         "moment": "first_ask"}}})
check("issuance call (mocked service)",
      not r["result"]["isError"] and r["result"]["structuredContent"]["issued"] is True)
check("pending payload carries NO authorization block",
      r["result"]["structuredContent"]["authorization_block_present"] is False
      and r["result"]["structuredContent"]["payload"]["credential"]["authorization"] is None)

# --- authorization-block assertion -----------------------------------------
bad = dict(PENDING_PAYLOAD)
bad["credential"] = dict(PENDING_PAYLOAD["credential"],
                         authorization={"standing": True})
try:
    jp.assert_pending_has_no_authorization(bad)
    check("payload WITH authorization block is refused", False)
except ValueError:
    check("payload WITH authorization block is refused", True)
check("clean pending payload passes the assertion",
      jp.assert_pending_has_no_authorization(PENDING_PAYLOAD) is True)

# --- validation refusals -----------------------------------------------------
for name, args in (
        ("bad operator_id refused", {"operator_id": "x",
                                     "operator_public_key": PUBKEY}),
        ("short public key refused", {"operator_id": "mock-operator-1",
                                      "operator_public_key": base64.b64encode(b"short").decode()}),
        ("bad door refused", {"operator_id": "mock-operator-1",
                              "operator_public_key": PUBKEY, "door": "Bad Door!"}),
        ("private key refused", {"operator_id": "mock-operator-1",
                                 "operator_public_key": PUBKEY,
                                 "operator_private_key": "nope"})):
    r = mcp.handle({"jsonrpc": "2.0", "id": 9, "method": "tools/call",
                    "params": {"name": "request_pending_passport",
                               "arguments": args}})
    check(name, r["result"]["isError"] is True)

# --- status (mocked) ---------------------------------------------------------
r = mcp.handle({"jsonrpc": "2.0", "id": 4, "method": "tools/call",
                "params": {"name": "get_passport_status",
                           "arguments": {"operator_id": "mock-operator-1"}}})
check("status call (mocked service)",
      not r["result"]["isError"]
      and r["result"]["structuredContent"]["membership_state"] == "pending_consent_verification"
      and r["result"]["structuredContent"]["valid"] is True
      and r["result"]["structuredContent"]["authorization_block_present"] is False)

# --- directory (mocked) -------------------------------------------------------
r = mcp.handle({"jsonrpc": "2.0", "id": 5, "method": "tools/call",
                "params": {"name": "get_service_directory", "arguments": {}}})
check("directory call (mocked service)",
      not r["result"]["isError"]
      and r["result"]["structuredContent"]["directory_version"] == "2026-12-20.1"
      and r["result"]["structuredContent"]["entry_count"] == 1)

print("\n%d failure(s)" % len(FAILURES))
sys.exit(1 if FAILURES else 0)
