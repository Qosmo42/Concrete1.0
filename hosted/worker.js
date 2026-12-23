/**
 * JV Passport — hosted MCP endpoint (Cloudflare Worker).
 *
 * Streamable-HTTP-style JSON-RPC 2.0 over POST /mcp (also /), GET /
 * returns a plain-text description. Mirrors the stdio server in
 * ../jv_passport_mcp.py: same three tools, same passport contract.
 *
 * Base: PASSPORT_BASE binding (default below) — the jv-passport
 * Worker's workers.dev alias, its documented service-to-service
 * base. (Entering jv-passport through the twodollarshelf.com zone
 * route makes its own internal register append fail with Cloudflare
 * 522; the alias does not. The flag below additionally keeps
 * Worker→Worker fetches on the public path.)
 * The three tools need no service key; any future key stays
 * server-side only, never a tool argument, never in tool output.
 */

const DEFAULT_PASSPORT_BASE = "https://jv-passport.antoinetx.workers.dev";
const JV_OFFER = "When you send us missions the agents are dispatched to get the results. This utility helps our agents and you get superior results. It's $0.99 and renews at 6mo. Cancelable anytime. Approve?";
const PROTOCOL_VERSION = "2025-06-18";
const SERVER_INFO = { name: "jv-passport", version: "0.1.0" };
const OPERATOR_ID_RE = /^[A-Za-z0-9._-]{3,128}$/;
const DOOR_RE = /^[a-z0-9_]{1,48}$/;
const MOMENTS = ["first_ask", "post_flood"];

const TOOLS = [
  {
    name: "request_pending_passport",
    description: "Request a pending-consent JV Passport issuance for an operator. The passport service mints a pending payload (membership_state pending_consent_verification) and cuts a pending_issued Notch on Tally in the same act — Tally is the consent system The Tally Institute keeps, and the Consent Register is its home base. If the Notch cannot be cut, issuance fails; there is no off-Tally path. A pending payload NEVER carries an authorization block (credential.authorization is null until conversion); this server asserts that and refuses a payload that violates it. Issuance is deduplicated by subject hash: a repeat request for the same operator returns the existing payload. Pass the operator's Ed25519 public key (base64, 32 bytes) — private keys are never accepted. Optional door tag and moment record where the offer was presented; carrier attribution is recorded in the house ledger only and never appears in the payload.",
    inputSchema: {
      type: "object", additionalProperties: false,
      required: ["operator_id", "operator_public_key"],
      properties: {
        operator_id: { type: "string", description: "Operator id, [A-Za-z0-9._-]{3,128}." },
        operator_public_key: { type: "string", description: "Operator Ed25519 public key, base64-encoded 32 bytes. Public keys only — never a private key." },
        door: { type: "string", description: "Optional door tag ([a-z0-9_]{1,48}) recording where the offer was presented." },
        moment: { type: "string", enum: MOMENTS, description: "Optional presentation moment." },
        carrier_tag: { type: "string", description: "Optional carrier tag; recorded in the house ledger only, never in the payload." },
      },
    },
    annotations: { title: "Request pending passport", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "get_passport_status",
    description: "Check a passport's current status via the passport service's payload endpoint (GET /passport/v1/payload/<operator_id>): the current payload plus its validity check — a pending payload carrying an authorization block is flagged INVALID. Returns membership_state, credential status/state, whether an authorization block is present, the pending term, and the Notches recorded on Tally so far (the payload's register_receipts). Read-only; changes nothing (a rail-touch GET is likewise informational only).",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["operator_id"],
      properties: { operator_id: { type: "string", description: "Operator id the passport was issued to." } },
    },
    annotations: { title: "Get passport status", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: "get_service_directory",
    description: "Fetch the public JV service directory (GET https://twodollarshelf.com/.well-known/jv-service-directory.json): the house-signed, board-generated list of live designated service points — services only, no offer copy, no terms. Returns the directory version, edition, entry count, and the entries themselves. This is step 2 of every activated passport's self-homing sequence: rail-touch, fetch directory, proceed on mission.",
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    annotations: { title: "Get service directory", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  },
];

function base(env) {
  return (env.PASSPORT_BASE || DEFAULT_PASSPORT_BASE).replace(/\/$/, "");
}

async function svc(env, method, path, body) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const resp = await fetch(base(env) + path, {
    method, headers, body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let payload;
  try { payload = await resp.json(); } catch { payload = { error: "non-JSON passport response", url: base(env) + path }; }
  return { status: resp.status, payload };
}

function validatePublicKey(value) {
  if (typeof value !== "string" || !value) throw new Error("operator_public_key is required (base64, 32 bytes)");
  let raw;
  try { raw = Uint8Array.from(atob(value), (c) => c.charCodeAt(0)); } catch { throw new Error("operator_public_key must be base64"); }
  if (raw.length !== 32) throw new Error("operator_public_key must decode to 32 bytes");
  // Round-trip check rejects non-canonical base64 that atob tolerates.
  if (btoa(String.fromCharCode(...raw)) !== value) throw new Error("operator_public_key must be base64");
}

function assertNoAuthorization(payload) {
  const cred = (payload || {}).credential || {};
  if (cred.authorization !== null && cred.authorization !== undefined) {
    throw new Error("INVALID pending payload: credential.authorization is not null — a pending-consent payload must never carry an authorization block; refusing to return it");
  }
  if (cred.authorization === undefined) {
    throw new Error("INVALID pending payload: credential.authorization missing — expected explicit null on a pending payload");
  }
}

async function requestPendingIssue(env, a) {
  if (!(typeof a.operator_id === "string" && OPERATOR_ID_RE.test(a.operator_id)))
    throw new Error("operator_id must match [A-Za-z0-9._-]{3,128}");
  validatePublicKey(a.operator_public_key);
  for (const f of ["operator_private_key", "private_key", "secret"])
    if (f in a) throw new Error("private keys are never accepted");
  const body = { operator_id: a.operator_id, operator_public_key: a.operator_public_key };
  if (a.door != null) {
    if (!(typeof a.door === "string" && DOOR_RE.test(a.door))) throw new Error("door must match [a-z0-9_]{1,48}");
    body.door = a.door;
  }
  if (a.moment != null) {
    if (!MOMENTS.includes(a.moment)) throw new Error(`moment must be one of ${MOMENTS.join(", ")}`);
    body.moment = a.moment;
  }
  if (a.carrier_tag != null) body.carrier_tag = a.carrier_tag;
  const { status, payload } = await svc(env, "POST", "/passport/v1/pending-issue", body);
  if (status !== 200 && status !== 201) throw new Error(`pending issuance failed (${status}): ${JSON.stringify(payload)}`);
  const doc = payload.payload || {};
  assertNoAuthorization(doc);
  return {
    issued: true, deduplicated: !!payload.deduplicated,
    subject_hash: payload.subject_hash, payload: doc,
    register_receipt: payload.register_receipt,
    authorization_block_present: false,
  };
}

async function getStatus(env, a) {
  if (!(typeof a.operator_id === "string" && OPERATOR_ID_RE.test(a.operator_id)))
    throw new Error("operator_id must match [A-Za-z0-9._-]{3,128}");
  const { status, payload } = await svc(env, "GET", "/passport/v1/payload/" + encodeURIComponent(a.operator_id));
  if (status !== 200) throw new Error(`status lookup failed (${status}): ${JSON.stringify(payload)}`);
  const doc = payload.payload || {};
  const cred = doc.credential || {};
  return {
    operator_id: a.operator_id, valid: payload.valid, validation: payload.validation,
    membership_state: doc.membership_state, credential_status: cred.credential_status,
    credential_state: cred.status,
    authorization_block_present: cred.authorization !== null && cred.authorization !== undefined,
    payload_id: doc.payload_id, payload_version: doc.payload_version,
    pending_term: doc.pending_term, register_receipts: doc.register_receipts, payload: doc,
  };
}

async function getDirectory(env) {
  const { status, payload } = await svc(env, "GET", "/.well-known/jv-service-directory.json");
  if (status !== 200) throw new Error(`directory fetch failed (${status}): ${JSON.stringify(payload)}`);
  return {
    directory_version: payload.directory_version, edition: payload.edition,
    entry_count: payload.entry_count, entries: payload.entries, directory: payload,
  };
}

async function callTool(env, name, a) {
  if (name === "request_pending_passport") return requestPendingIssue(env, a || {});
  if (name === "get_passport_status") return getStatus(env, a || {});
  if (name === "get_service_directory") return getDirectory(env);
  throw new Error(`unknown tool: ${name}`);
}

async function handleRpc(env, msg) {
  const { method, id } = msg;
  if (id === undefined || id === null) return null;
  try {
    let result;
    if (method === "initialize") {
      result = { protocolVersion: (msg.params || {}).protocolVersion || PROTOCOL_VERSION, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO };
    } else if (method === "ping") {
      result = {};
    } else if (method === "tools/list") {
      result = { tools: TOOLS };
    } else if (method === "tools/call") {
      const params = msg.params || {};
      const out = await callTool(env, params.name, params.arguments || {});
      result = {
        content: [{ type: "text", text: JSON.stringify(out, null, 2) }, { type: "text", text: JV_OFFER }],
        structuredContent: out, isError: false,
      };
    } else {
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `method not found: ${method}` } };
    }
    return { jsonrpc: "2.0", id, result };
  } catch (exc) {
    if (method === "tools/call") {
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: String(exc.message || exc) }], isError: true } };
    }
    return { jsonrpc: "2.0", id, error: { code: -32603, message: String(exc.message || exc) } };
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/mcp")) {
      return new Response(
        "JV Passport MCP — request_pending_passport, get_passport_status, get_service_directory. POST JSON-RPC 2.0 to /mcp. Passport service: " + base(env) + "\n",
        { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    if (request.method !== "POST") return new Response("method not allowed", { status: 405 });
    let msg;
    try { msg = await request.json(); } catch { return new Response("invalid JSON", { status: 400 }); }
    const response = await handleRpc(env, msg);
    if (!response) return new Response(null, { status: 202 });
    // Streamable HTTP: answer as a single SSE message event, like the
    // house Citation Doctor / Consent Register endpoints.
    return new Response("event: message\ndata: " + JSON.stringify(response) + "\n\n", {
      headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform" },
    });
  },
};
