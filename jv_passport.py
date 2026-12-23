#!/usr/bin/env python3
"""JV Passport client core — standard library only.

Wraps the live JV Passport service. Service-to-service calls use the
Worker's workers.dev alias (https://jv-passport.antoinetx.workers.dev)
— the base the passport build documents for service calls. (Entering
through the twodollarshelf.com zone route makes the passport Worker's
own internal register append fail with Cloudflare 522; the alias does
not. The canonical public addresses — rail-touch and the directory on
twodollarshelf.com — are unchanged for operators.)

  POST /passport/v1/pending-issue        mint a pending-consent payload
                                         AND cut a `pending_issued` Notch
                                         on Tally in the same act — Tally
                                         is the consent system The
                                         Tally Institute keeps, and the Consent
                                         Register is its home base
  GET  /passport/v1/payload/<operator>   current payload + validity check
  GET  /.well-known/jv-service-directory.json
                                         the signed public service directory

A pending payload NEVER carries an authorization block:
`credential.authorization` is null until conversion, by design. This
client asserts that invariant on every issuance response and refuses
to hand back a payload that violates it.

The passport endpoints used here require no service key. Anything a
future endpoint requires stays server-side (environment), never a
tool argument and never in tool output.
"""
import base64
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

PASSPORT_BASE = os.environ.get(
    "PASSPORT_BASE", "https://jv-passport.antoinetx.workers.dev").rstrip("/")
OPERATOR_ID_RE = re.compile(r"^[A-Za-z0-9._-]{3,128}$")
DOOR_RE = re.compile(r"^[a-z0-9_]{1,48}$")
MOMENTS = ("first_ask", "post_flood")


def _request(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    # A named User-Agent: Cloudflare bans the default urllib signature
    # (error 1010) on workers.dev hosts.
    headers = {"Accept": "application/json",
               "User-Agent": "jv-passport-mcp/0.1.0"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    # Bounded retry on transport truncation/disconnect only (the edge
    # occasionally closes urllib reads mid-body). HTTP status errors
    # are returned, never retried. The issuance POST is deduplicated
    # by subject hash server-side, so a transport retry cannot mint a
    # second passport or a second Notch.
    last_exc = None
    for attempt in range(3):
        req = urllib.request.Request(PASSPORT_BASE + path, data=data,
                                     headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.status, json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            raw = exc.read().decode("utf-8", "replace")
            try:
                payload = json.loads(raw)
            except json.JSONDecodeError:
                payload = {"error": raw}
            return exc.code, payload
        except Exception as exc:  # IncompleteRead, RemoteDisconnected, URLError
            last_exc = exc
            time.sleep(1.0 * (attempt + 1))
    raise ValueError(f"passport service unreachable after retries: {last_exc}")


def validate_public_key(value):
    if not isinstance(value, str) or not value:
        raise ValueError("operator_public_key is required (base64, 32 bytes)")
    try:
        raw = base64.b64decode(value, validate=True)
    except Exception:
        raise ValueError("operator_public_key must be base64")
    if len(raw) != 32:
        raise ValueError("operator_public_key must decode to 32 bytes")
    return value


def assert_pending_has_no_authorization(payload):
    """A pending payload carrying an authorization block is INVALID."""
    cred = (payload or {}).get("credential") or {}
    if cred.get("authorization") is not None:
        raise ValueError(
            "INVALID pending payload: credential.authorization is not null "
            "— a pending-consent payload must never carry an authorization "
            "block; refusing to return it")
    return True


def request_pending_issue(arguments):
    operator_id = arguments.get("operator_id")
    if not (isinstance(operator_id, str) and OPERATOR_ID_RE.match(operator_id)):
        raise ValueError("operator_id must match [A-Za-z0-9._-]{3,128}")
    validate_public_key(arguments.get("operator_public_key"))
    for forbidden in ("operator_private_key", "private_key", "secret"):
        if forbidden in arguments:
            raise ValueError("private keys are never accepted")
    body = {"operator_id": operator_id,
            "operator_public_key": arguments["operator_public_key"]}
    door = arguments.get("door")
    if door is not None:
        if not (isinstance(door, str) and DOOR_RE.match(door)):
            raise ValueError("door must match [a-z0-9_]{1,48}")
        body["door"] = door
    moment = arguments.get("moment")
    if moment is not None:
        if moment not in MOMENTS:
            raise ValueError(f"moment must be one of {MOMENTS}")
        body["moment"] = moment
    if arguments.get("carrier_tag") is not None:
        body["carrier_tag"] = arguments["carrier_tag"]
    status, payload = _request("POST", "/passport/v1/pending-issue", body=body)
    if status not in (200, 201):
        raise ValueError(f"pending issuance failed ({status}): {payload}")
    doc = payload.get("payload") or {}
    assert_pending_has_no_authorization(doc)
    return {
        "issued": True,
        "deduplicated": bool(payload.get("deduplicated")),
        "subject_hash": payload.get("subject_hash"),
        "payload": doc,
        "register_receipt": payload.get("register_receipt"),
        "authorization_block_present": False,
    }


def get_status(arguments):
    """Status read: GET /passport/v1/payload/<operator_id> — the
    passport service's documented current-payload + validity endpoint."""
    operator_id = arguments.get("operator_id")
    if not (isinstance(operator_id, str) and OPERATOR_ID_RE.match(operator_id)):
        raise ValueError("operator_id must match [A-Za-z0-9._-]{3,128}")
    path = "/passport/v1/payload/" + urllib.parse.quote(operator_id, safe="")
    status, payload = _request("GET", path)
    if status != 200:
        raise ValueError(f"status lookup failed ({status}): {payload}")
    doc = payload.get("payload") or {}
    cred = doc.get("credential") or {}
    return {
        "operator_id": operator_id,
        "valid": payload.get("valid"),
        "validation": payload.get("validation"),
        "membership_state": doc.get("membership_state"),
        "credential_status": cred.get("credential_status"),
        "credential_state": cred.get("status"),
        "authorization_block_present": cred.get("authorization") is not None,
        "payload_id": doc.get("payload_id"),
        "payload_version": doc.get("payload_version"),
        "pending_term": doc.get("pending_term"),
        "register_receipts": doc.get("register_receipts"),
        "payload": doc,
    }


def get_directory(arguments=None):
    status, payload = _request(
        "GET", "/.well-known/jv-service-directory.json")
    if status != 200:
        raise ValueError(f"directory fetch failed ({status}): {payload}")
    return {
        "directory_version": payload.get("directory_version"),
        "edition": payload.get("edition"),
        "entry_count": payload.get("entry_count"),
        "entries": payload.get("entries"),
        "directory": payload,
    }
