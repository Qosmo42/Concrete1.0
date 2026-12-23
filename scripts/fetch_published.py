#!/usr/bin/env python
"""Skill 1 (published models) - fetch_published.

Downloads the definition (TMDL) of a semantic model that is PUBLISHED in a Fabric / Power BI workspace into a local
``<name>.SemanticModel`` folder, so the rest of the pipeline can treat it like any other model (``--model-dir``).

READ-ONLY. The only requests this script can issue are:
  * GET   on /v1/workspaces, /v1/workspaces/{id}/semanticModels and the long-running-operation status/result URLs
  * POST  on /v1/workspaces/{id}/semanticModels/{id}/getDefinition  (it reads; it does not change the model)
Anything else is refused by ``assert_read_only``. The access token is obtained from an existing session of the Azure CLI
(``az account get-access-token``), is kept in memory and is never written to disk, logged or put in an output file.

Permissions are PROBED, not assumed. Outcome (``fetch-result.json``):
  full         getDefinition succeeded -> formulas available -> continue with the normal pipeline
  no-formulas  the model is visible but its definition is denied -> only names/values (composite report) are possible
  blocked      the model cannot be found or the service is unreachable

Usage:
  python fetch_published.py --workspace "<workspace name>" --model "<model name>" --out <folder> [--tenant <domain|guid>]
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pbv import __version__, common  # noqa: E402

API = "https://api.fabric.microsoft.com"
SKILL_HEADER = {"x-ms-fabric-skill": "semantic-model-authoring"}  # required by the semantic-model skill on every Fabric call
UUID = re.compile(r"^[0-9a-fA-F]{8}-([0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$")

# ----------------------------------------------------------------------------------------------- read-only guard
_ALLOWED_GET = [re.compile(p) for p in (
    r"^/v1/workspaces$",
    r"^/v1/workspaces/[0-9a-fA-F-]{36}/semanticModels$",
    r"^/v1/operations/[0-9a-fA-F-]{36}$",
    r"^/v1/operations/[0-9a-fA-F-]{36}/result$",
)]
_ALLOWED_POST = [re.compile(r"^/v1/workspaces/[0-9a-fA-F-]{36}/semanticModels/[0-9a-fA-F-]{36}/getDefinition$")]
_OP_PATH = re.compile(r"^/v1/operations/[0-9a-fA-F-]{36}(/result)?$")
# A long-running operation is polled at the URL the service returns in 'Location'. Fabric answers with a CLUSTER host
# (observed: wabi-<region>-redirect.analysis.windows.net). Only that exact shape, only for operation paths, only GET.
_CLUSTER_HOST = re.compile(r"^wabi-[a-z0-9-]+\.analysis\.windows\.net$")


def assert_read_only(method: str, url: str) -> None:
    """Refuse everything except the few read-only calls this tool needs. Raises PermissionError."""
    u = urllib.parse.urlparse(url)
    host = u.netloc.lower()
    if u.scheme != "https":
        raise PermissionError(f"https required: {url[:30]}")
    if host == "api.fabric.microsoft.com":
        allowed = _ALLOWED_GET if method == "GET" else _ALLOWED_POST if method == "POST" else []
    elif _CLUSTER_HOST.match(host) and method == "GET" and _OP_PATH.match(u.path):
        allowed = [_OP_PATH]          # operation status/result on the cluster host returned by the service
    else:
        raise PermissionError(f"host/call not allowed: {method} {host}{u.path}")
    if not any(rx.match(u.path) for rx in allowed):
        raise PermissionError(f"{method} {u.path} is not an allowed read-only call")
    if method == "POST":
        q = urllib.parse.parse_qs(u.query)
        if set(q) - {"format"} or (q.get("format") and q["format"][0] not in ("TMDL", "TMSL")):
            raise PermissionError("getDefinition accepts only ?format=TMDL|TMSL")


# ----------------------------------------------------------------------------------------------- transport
def make_ssl_context(ca_bundle: Optional[str]) -> ssl.SSLContext:
    """TLS verification is ALWAYS on. Behind a TLS-inspecting proxy pass --ca-bundle (or set REQUESTS_CA_BUNDLE)."""
    path = ca_bundle or os.environ.get("REQUESTS_CA_BUNDLE") or os.environ.get("SSL_CERT_FILE")
    return ssl.create_default_context(cafile=path) if path else ssl.create_default_context()


def get_token(az: Optional[str], tenant: Optional[str], ca_bundle: Optional[str]) -> str:
    az = az or common.find_npm_cli("az") or "az"
    cmd = [az, "account", "get-access-token", "--resource", API, "--query", "accessToken", "-o", "tsv"]
    if tenant:
        cmd += ["--tenant", tenant]
    env = dict(os.environ, AZURE_CORE_COLLECT_TELEMETRY="false", AZURE_CORE_NO_COLOR="true")
    if ca_bundle:
        env["REQUESTS_CA_BUNDLE"] = ca_bundle
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", env=env, timeout=120)
    except FileNotFoundError:
        raise SystemExit("Azure CLI ('az') not found. Install it and run 'az login --tenant <tenant>', or pass --az <path>.")
    tok = r.stdout.strip()
    if r.returncode or not tok:
        raise SystemExit("Could not get a token from the Azure CLI. Run 'az login --tenant <tenant>' first.")
    return tok


class Client:
    def __init__(self, token: str, ctx: ssl.SSLContext):
        self._token, self._ctx = token, ctx

    def call(self, method: str, url: str) -> Tuple[int, Dict[str, str], Any]:
        assert_read_only(method, url)
        req = urllib.request.Request(url, method=method, data=(b"" if method == "POST" else None),
                                     headers={"Authorization": "Bearer " + self._token, "Content-Type": "application/json", **SKILL_HEADER})
        try:
            resp = urllib.request.urlopen(req, timeout=90, context=self._ctx)
            code, hdr, raw = resp.status, dict(resp.headers), resp.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as e:
            code, hdr, raw = e.code, dict(e.headers), e.read().decode("utf-8", "replace")
        try:
            body: Any = json.loads(raw) if raw.strip()[:1] in "{[" else raw
        except ValueError:
            body = raw
        return code, hdr, body


# ----------------------------------------------------------------------------------------------- logic
def _error_code(body: Any) -> Optional[str]:
    return body.get("errorCode") if isinstance(body, dict) else None


def find_by_name(items: List[Dict[str, Any]], name: str) -> List[Dict[str, Any]]:
    exact = [x for x in items if x.get("displayName") == name]
    return exact or [x for x in items if (x.get("displayName") or "").lower() == name.lower()]


def resolve(client: Client, workspace: str, model: str) -> Dict[str, Any]:
    """Return {'status': 'ok', workspaceId, modelId} or {'status': 'blocked', 'reason': ...}. Names or GUIDs are accepted."""
    code, _h, body = client.call("GET", f"{API}/v1/workspaces")
    if code != 200:
        return {"status": "blocked", "reason": f"cannot list workspaces (HTTP {code}, {_error_code(body)})"}
    ws = [{"id": workspace, "displayName": workspace}] if UUID.match(workspace) else find_by_name(body.get("value", []), workspace)
    if not ws:
        return {"status": "blocked", "reason": "workspace not found among the ones your account can see (wrong tenant, name, or no access)"}
    if len(ws) > 1:
        return {"status": "blocked", "reason": f"{len(ws)} workspaces share that name; pass the workspace GUID"}
    wid = ws[0]["id"]
    code, _h, body = client.call("GET", f"{API}/v1/workspaces/{wid}/semanticModels")
    if code != 200:
        return {"status": "blocked", "reason": f"cannot list semantic models (HTTP {code}, {_error_code(body)})"}
    ms = [{"id": model, "displayName": model}] if UUID.match(model) else find_by_name(body.get("value", []), model)
    if not ms:
        return {"status": "blocked", "reason": "semantic model not found in that workspace"}
    if len(ms) > 1:
        return {"status": "blocked", "reason": f"{len(ms)} models share that name; pass the model GUID"}
    return {"status": "ok", "workspaceId": wid, "workspaceName": ws[0]["displayName"], "modelId": ms[0]["id"], "modelName": ms[0]["displayName"]}


def get_definition(client: Client, wid: str, mid: str, fmt: str = "TMDL", max_wait: int = 180) -> Tuple[str, Any]:
    """('full', parts) | ('denied', detail) | ('error', detail). Handles the long-running-operation protocol."""
    code, hdr, body = client.call("POST", f"{API}/v1/workspaces/{wid}/semanticModels/{mid}/getDefinition?format={fmt}")
    if code in (401, 403, 404):
        return "denied", {"http": code, "errorCode": _error_code(body)}
    if code == 200:
        return "full", (body.get("definition", {}).get("parts", []) if isinstance(body, dict) else [])
    if code != 202:
        return "error", {"http": code, "errorCode": _error_code(body)}
    loc = hdr.get("Location") or hdr.get("location") or ""
    deadline = time.time() + max_wait
    wait = int(hdr.get("Retry-After") or 2)
    while time.time() < deadline:
        time.sleep(max(1, min(wait, 10)))
        c2, h2, b2 = client.call("GET", loc)
        status = b2.get("status") if isinstance(b2, dict) else None
        if c2 != 200 or status in ("Failed", "Undefined"):
            return "error", {"http": c2, "status": status}
        if status == "Succeeded":
            c3, _h3, b3 = client.call("GET", loc.rstrip("/") + "/result")
            if c3 != 200 or not isinstance(b3, dict):
                return "error", {"http": c3}
            return "full", b3.get("definition", {}).get("parts", [])
        wait = int(h2.get("Retry-After") or 2)
    return "error", {"timeout": max_wait}


def write_parts(parts: List[Dict[str, Any]], out_model_dir: str) -> int:
    """Write the TMDL parts of a definition into <out_model_dir>/definition/... Refuses paths that escape the folder."""
    root = os.path.abspath(out_model_dir)
    n = 0
    for part in parts:
        rel = part["path"]
        if rel.startswith(".") or rel.endswith(".platform"):
            continue  # service metadata, not part of the model
        dest = os.path.abspath(os.path.join(root, *rel.split("/")))
        if not (dest == root or dest.startswith(root + os.sep)):
            raise SystemExit(f"refusing a definition part outside the output folder: {rel}")
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        if part.get("payloadType", "InlineBase64") != "InlineBase64":
            raise SystemExit(f"unsupported payload type for {rel}")
        with open(dest, "wb") as fh:
            fh.write(base64.b64decode(part["payload"]))
        n += 1
    return n


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workspace", required=True, help="workspace display name or GUID")
    ap.add_argument("--model", required=True, help="semantic model display name or GUID")
    ap.add_argument("--out", required=True, help="NEW folder; the definition is written to <out>/<model>.SemanticModel")
    ap.add_argument("--tenant", help="tenant domain or GUID of the az session to use")
    ap.add_argument("--az", help="path to the Azure CLI executable (if it is not on PATH)")
    ap.add_argument("--ca-bundle", help="PEM file with the CAs to trust (TLS-inspecting corporate proxy). Verification stays ON")
    args = ap.parse_args()

    out = os.path.abspath(args.out)
    common.prepare_output_dir(out)
    ctx = make_ssl_context(args.ca_bundle)
    client = Client(get_token(args.az, args.tenant, args.ca_bundle), ctx)

    res = resolve(client, args.workspace, args.model)
    result: Dict[str, Any] = {"schemaVersion": "1.0", "tool": {"name": "powerbi-validation-agent", "version": __version__, "skill": "model-inspector/fetch_published"},
                              "generatedAt": common.utc_now(), "mode": None, "evidence": "service-probe", "probe": []}
    if res["status"] != "ok":
        result.update(mode="blocked", reason=res["reason"])
        common.write_json(os.path.join(out, "fetch-result.json"), result)
        print(json.dumps({"mode": "blocked", "reason": res["reason"]}, ensure_ascii=False))
        return 2
    wid, mid = res["workspaceId"], res["modelId"]
    result["probe"].append({"step": "resolve", "ok": True})
    state, detail = get_definition(client, wid, mid, "TMDL")
    result["probe"].append({"step": "getDefinition(TMDL)", "outcome": state, "detail": detail if state != "full" else {"parts": len(detail)}})
    if state == "full":
        model_dir = os.path.join(out, re.sub(r"[^\w .-]", "_", res["modelName"]) + ".SemanticModel")
        n = write_parts(detail, model_dir)
        if n == 0 or not os.path.isdir(os.path.join(model_dir, "definition")):
            result.update(mode="blocked", reason="the service returned no TMDL definition parts")
            common.write_json(os.path.join(out, "fetch-result.json"), result)
            print(json.dumps({"mode": "blocked", "reason": result["reason"]}))
            return 2
        result.update(mode="full", semanticModelDir=model_dir, files=n,
                      warning="The definition contains data-source server names. Keep it local; do not publish it.")
        code = 0
    else:
        result.update(mode="no-formulas", reason="the model is visible but its definition cannot be read with this account: only names and values are possible (composite report)",
                      modelId=mid, workspaceId=wid)
        code = 4
    common.write_json(os.path.join(out, "fetch-result.json"), result)
    print(json.dumps({k: result[k] for k in ("mode", "semanticModelDir", "files", "reason") if k in result}, ensure_ascii=False))
    return code


if __name__ == "__main__":
    sys.exit(main())
