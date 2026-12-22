"""Client tools the model can call. Blocking tools return an outcome the runner acts on."""
from __future__ import annotations

import json
from dataclasses import dataclass

import httpx
from sqlmodel import Session

from .. import models as m
from .. import store
from ..config import Settings

NPPES_URL = "https://npiregistry.cms.hhs.gov/api/"
BLOCKING = {"request_approval": "approval", "request_human": "human", "finish": "finish"}


@dataclass
class ToolContext:
    session: Session
    task_id: int
    settings: Settings
    http: httpx.Client


@dataclass
class ToolOutcome:
    content: str
    is_error: bool = False
    block: str | None = None
    data: dict | None = None


def _spec(name: str, description: str, props: dict) -> dict:
    return {
        "name": name,
        "description": description,
        "strict": True,
        "input_schema": {"type": "object", "properties": props, "required": list(props), "additionalProperties": False},
    }


S = {"type": "string"}
TOOL_SPECS = [
    _spec("get_plan_facts", "Household insurance plan facts: network type, payer id, phone lines, verification script.", {}),
    _spec("get_member", "A household member's details (name, DOB, member id, group id, phone). Use 'primary' for the main member.",
          {"name_or_primary": S}),
    _spec("npi_lookup", "Search the NPPES registry for a provider. Returns NPI, name, specialty, practice address, phone.",
          {"first_name": S, "last_name": S, "city": S, "state": {"type": "string", "description": "Two-letter state, e.g. CA"}}),
    _spec("find_contact", "Search saved provider-office contacts by name or NPI.", {"query": S}),
    _spec("upsert_contact", "Save or update a provider office contact. Pass empty strings for unknown fields.",
          {"name": S, "npi": S, "specialty": S, "phone": S, "fax": S, "email": S, "address": S, "notes": S}),
    _spec("record_evidence", "Record one piece of evidence for the verdict. Required before finishing with yes/no.",
          {"claim": S, "verdict": {"type": "string", "enum": list(m.VERDICTS)},
           "source_kind": {"type": "string", "enum": list(m.SOURCE_KINDS)},
           "source_detail": S, "quote": S, "observed_at": {"type": "string", "description": "ISO date of the observation"}}),
    _spec("request_approval", "Pause and ask Partner to approve an action before doing it. Ends your turn until she answers.",
          {"action": S, "preview": {"type": "string", "description": "Exactly what will be sent/submitted, rendered for her"},
           "payload": {"type": "string", "description": "JSON string of the structured action"}}),
    _spec("request_human", "Pause and hand off to Partner when a human must act (e.g. call an office). Ends your turn.",
          {"what_i_need": S, "script": {"type": "string", "description": "Exact words/questions for her, or empty"}}),
    _spec("finish", "Finish the task with a plain-English summary and, for coverage questions, a verdict.",
          {"summary": S, "verdict": {"type": "string", "enum": list(m.VERDICTS) + ["none"]}}),
]

SERVER_TOOLS = [
    {"type": "web_search_20260209", "name": "web_search", "max_uses": 8},
    {"type": "web_fetch_20260209", "name": "web_fetch", "max_uses": 8, "max_content_tokens": 20000},
]


def _member_dict(mem: m.HouseholdMember) -> dict:
    return {"name": mem.name, "dob": mem.dob, "member_id": mem.member_id, "group_id": mem.group_id,
            "phone": mem.phone, "is_primary": mem.is_primary, "has_auth_letter": bool(mem.auth_letter_path)}


def _contact_dict(c: m.Contact) -> dict:
    return {"id": c.id, "name": c.name, "npi": c.npi, "specialty": c.specialty, "phone": c.phone, "fax": c.fax,
            "email": c.email, "address": c.address, "notes": c.notes, "last_outcome": c.last_outcome}


def _npi_lookup(args: dict, ctx: ToolContext) -> ToolOutcome:
    params = {"version": "2.1", "limit": 10}
    for k in ("first_name", "last_name", "city", "state"):
        if args.get(k):
            params[k] = args[k]
    try:
        r = ctx.http.get(NPPES_URL, params=params, timeout=20)
        r.raise_for_status()
        data = r.json()
    except (httpx.HTTPError, ValueError) as exc:
        return ToolOutcome(f"NPPES lookup failed: {exc}", is_error=True)
    out = []
    for res in data.get("results", []):
        basic = res.get("basic", {})
        loc = next((a for a in res.get("addresses", []) if a.get("address_purpose") == "LOCATION"), {})
        tax = next((t for t in res.get("taxonomies", []) if t.get("primary")), (res.get("taxonomies") or [{}])[0])
        out.append({
            "npi": str(res.get("number", "")),
            "name": f"{basic.get('first_name', '')} {basic.get('last_name', '')} {basic.get('credential', '')}".strip(),
            "specialty": tax.get("desc", ""),
            "address": ", ".join(x for x in (loc.get("address_1"), loc.get("city"), loc.get("state"), (loc.get("postal_code") or "")[:5]) if x),
            "phone": loc.get("telephone_number", ""),
        })
    if not out:
        return ToolOutcome("No NPPES matches. Try without city, or check the spelling.")
    return ToolOutcome(json.dumps(out))


def execute(name: str, args: dict, ctx: ToolContext) -> ToolOutcome:
    s = ctx.session
    try:
        if name == "get_plan_facts":
            facts = store.plan_facts(s)
            if not facts:
                return ToolOutcome("No plan facts recorded yet. Ask Partner to fill Settings → Plan facts.")
            return ToolOutcome("\n".join(f"{f.key}: {f.value}" + (f"  (source: {f.source})" if f.source else "") for f in facts))
        if name == "get_member":
            mem = store.get_member(s, args["name_or_primary"])
            if mem is None:
                return ToolOutcome(f"No household member matches {args['name_or_primary']!r}.", is_error=True)
            return ToolOutcome(json.dumps(_member_dict(mem)))
        if name == "npi_lookup":
            return _npi_lookup(args, ctx)
        if name == "find_contact":
            return ToolOutcome(json.dumps([_contact_dict(c) for c in store.find_contact(s, args["query"])]))
        if name == "upsert_contact":
            c = store.upsert_contact(s, args)
            return ToolOutcome(json.dumps(_contact_dict(c)))
        if name == "record_evidence":
            if args["verdict"] not in m.VERDICTS or args["source_kind"] not in m.SOURCE_KINDS:
                return ToolOutcome("verdict must be yes/no/unclear and source_kind one of the listed kinds.", is_error=True)
            store.add_evidence(s, ctx.task_id, args["claim"], args["verdict"], args["source_kind"],
                               args["source_detail"], args["quote"], args["observed_at"])
            return ToolOutcome("Evidence recorded.")
        if name == "request_approval":
            try:
                payload = json.loads(args.get("payload") or "{}")
            except ValueError:
                payload = {"raw": args.get("payload", "")}
            return ToolOutcome("Approval requested; waiting for Partner.", block="approval",
                               data={"action": args["action"], "preview": args["preview"], "payload": payload})
        if name == "request_human":
            return ToolOutcome("Handed off to Partner.", block="human",
                               data={"what_i_need": args["what_i_need"], "script": args.get("script", "")})
        if name == "finish":
            verdict = args.get("verdict", "none")
            if verdict not in m.VERDICTS + ("none",):
                return ToolOutcome("verdict must be yes, no, unclear or none.", is_error=True)
            if verdict in ("yes", "no") and not store.has_evidence(s, ctx.task_id):
                return ToolOutcome("Cannot finish with yes/no: no evidence recorded. Call record_evidence first or finish with verdict 'unclear'.", is_error=True)
            return ToolOutcome("Finished.", block="finish", data={"summary": args["summary"], "verdict": None if verdict == "none" else verdict})
        return ToolOutcome(f"Unknown tool {name!r}.", is_error=True)
    except KeyError as exc:
        return ToolOutcome(f"Missing argument {exc}.", is_error=True)
