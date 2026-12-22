#!/usr/bin/env python3
"""Step 2: query the knowledge graph for one task and rebuild the graph part of its task context.

Usage:
    python query_kg.py --task M2U-B [--compare]
    python query_kg.py --task U2S-B [--compare]
    python query_kg.py --task M2U-B --task-list <file> --task-config <file>

Connection settings come from the environment: NEO4J_URI (default bolt://127.0.0.1:7687),
NEO4J_USER (default neo4j) and NEO4J_PASSWORD (required). The script only runs MATCH queries.

What it does, in the order used when the task was solved:
  1. reads the task from the task list: device, source and target endpoint, mapping uids and rule uids;
  2. runs the queries of the context builder used in the paper (endpoint, protocol, storage policy,
     deployment profile, protocol specification items, device points, pre-checks of the listed mappings,
     directed mappings with their input and output bindings and ordered rules, components of composite points);
  3. applies the same checks: every listed mapping and rule must exist and belong to the endpoint pair,
     the selected mapping set and rule set must equal the task list, mappings and rules not yet confirmed
     by a passing run must be taken in explicitly, and the task configuration must agree with the
     deployment profiles in the graph;
  4. writes the result to <example>/2_kg_query/retrieved_from_graph.json;
  5. with --compare, compares the result with the recorded task context full_task_context.json.

A failed check stops the script with a message that starts with "refused:". The queries and checks are
taken from the project's context builder without change; the error messages are translated to English.
The parts of the task context that do not come from the graph (task requirements resolved from the
requirement file, and the language bindings of the project configuration) are not rebuilt here.
"""
import argparse
import hashlib
import json
import os
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
EXAMPLES = {"M2U-B": REPO / "example_m2u_b", "U2S-B": REPO / "example_u2s_b"}
TASK_LIST = REPO / "runtime/metamodel/experiments/zinc_smelting_expanded_v2/task_mapping_list.json"
# settings of the recorded solving: experiment mode; mappings and rules of the task list that were not yet
# confirmed by a passing run are taken in explicitly
MODE, INCLUDE_PENDING, LANGUAGE, INSTANCE_TAG = "experiment", True, "python", ""


def refuse(msg):
    sys.exit(f"refused: {msg}")


def props(rec, key):
    return dict(rec[key]) if rec and rec.get(key) is not None else None


def order_key(kind, owner_uid, items, key):
    seen = []
    for it in items:
        v = (it.get("rel") or {}).get(key) if "rel" in it else it.get(key)
        if v is None or isinstance(v, bool) or not isinstance(v, int):
            refuse(f"{kind} order key {key} missing or not an integer ({v!r}) in {owner_uid}")
        seen.append(v)
    if len(set(seen)) != len(seen):
        refuse(f"{kind} order key {key} repeated in {owner_uid}")
    return sorted(items, key=lambda it: (it.get("rel") or {}).get(key) if "rel" in it else it.get(key))


# ---------------------------------------------------------------- queries (from the context builder)
Q_ENDPOINT = "MATCH (e:Endpoint {uid:$v}) RETURN properties(e) AS e ORDER BY e.uid"
Q_PROTOCOL = """MATCH (e:Endpoint {uid:$u})-[:USES_PROTOCOL]->(p:Protocol)
                     OPTIONAL MATCH (e)-[:HAS_STORAGE_POLICY]->(sp:StoragePolicy)
                     RETURN properties(e) AS e, properties(p) AS p, properties(sp) AS sp"""
Q_PROFILE = ("MATCH (e:Endpoint {uid:$u})-[:HAS_PROFILE]->(pr:DeploymentProfile) "
             "RETURN properties(pr) AS pr ORDER BY pr.uid")
Q_SPECS = """MATCH (p:Protocol {name:$pn})-[:HAS_SPEC]->(s:ProtocolSpec)-[:HAS_ITEM]->(i:SpecItem)
                        RETURN properties(s) AS s, properties(i) AS i
                        ORDER BY s.uid, i.uid"""
Q_DEVICES = """MATCH (d:Device)
                              OPTIONAL MATCH (d)-[:HAS_POINT]->(p:SemanticPoint)
                              RETURN d.uid AS uid, d.asset_id AS asset_id, d.name AS name,
                                     d.device_kind AS device_kind, count(p) AS n_top
                              ORDER BY d.uid"""
Q_TOP_POINTS = "MATCH (d:Device {uid:$d})-[:HAS_POINT]->(p:SemanticPoint) RETURN p.uid AS u ORDER BY p.uid"
Q_PREFLIGHT_MAPPING = """MATCH (am:AddressMapping {uid:$u})
                     OPTIONAL MATCH (sb:EndpointBinding)-[:SOURCE_INPUT]->(am)
                     OPTIONAL MATCH (sbe:Endpoint)-[:HAS_BINDING]->(sb)
                     WITH am, collect(DISTINCT [sb.uid, sbe.uid]) AS ins
                     OPTIONAL MATCH (am)-[:TARGET_OUTPUT]->(tb:EndpointBinding)
                     OPTIONAL MATCH (tbe:Endpoint)-[:HAS_BINDING]->(tb)
                     WITH am, ins, collect(DISTINCT [tb.uid, tbe.uid]) AS outs
                     OPTIONAL MATCH (am)-[:TARGET_OUTPUT]->(tr:EndpointBinding)-[:REPRESENTS]->(cp:SemanticPoint)
                                    <-[:HAS_POINT]-(:Device {uid:$d})
                     RETURN am.uid AS u, am.mode AS mode, am.status AS status, ins, outs,
                            count(DISTINCT tr) AS n_top_out"""
Q_PREFLIGHT_RULE = "MATCH (tr:TransformRule {uid:$u}) RETURN tr.uid AS u, tr.validation_status AS vs"
Q_POINT_MAPPINGS = """MATCH (d:Device {uid:$d})-[:HAS_POINT]->(pt:SemanticPoint)
                     MATCH (pt)<-[:MAPS_POINT]-(am:AddressMapping {mode:'point'})
                     MATCH (se:Endpoint {uid:$se})-[:HAS_BINDING]->(bs:EndpointBinding)-[:REPRESENTS]->(pt)
                     MATCH (te:Endpoint {uid:$te})-[:HAS_BINDING]->(bt:EndpointBinding)-[:REPRESENTS]->(pt)
                     MATCH (am)-[:HAS_BINDING]->(bs)
                     MATCH (am)-[:HAS_BINDING]->(bt)
                     RETURN properties(am) AS am, properties(pt) AS pt,
                            properties(bs) AS bs, properties(bt) AS bt
                     ORDER BY am.uid, bs.uid, bt.uid"""
Q_DIRECTED = """MATCH (d:Device {uid:$d})-[:HAS_POINT]->(cp:SemanticPoint)
                      MATCH (te:Endpoint {uid:$te})-[:HAS_BINDING]->(tb:EndpointBinding)-[:REPRESENTS]->(cp)
                      MATCH (tb)<-[t:TARGET_OUTPUT]-(am:AddressMapping {mode:'directed'})
                      WHERE true
                      MATCH (am)<-[si:SOURCE_INPUT]-(sb:EndpointBinding)<-[:HAS_BINDING]-(se:Endpoint {uid:$se})
                      WITH cp, am, tb, t,
                           collect(DISTINCT {binding: properties(sb), rel: properties(si)}) AS inputs
                      OPTIONAL MATCH (am)-[u:USES_RULE]->(tr:TransformRule)
                      WITH cp, am, inputs,
                           collect(DISTINCT {binding: properties(tb), rel: properties(t)}) AS outputs,
                           [x IN collect({rule: properties(tr), `order`: u.order}) WHERE x.rule IS NOT NULL] AS rules
                      RETURN properties(cp) AS cp, properties(am) AS am, inputs, outputs, rules
                      ORDER BY am.uid"""
Q_COMPONENTS = """MATCH (cp:SemanticPoint {uid:$u})-[hc:HAS_COMPONENT]->(c:SemanticPoint)
               RETURN properties(c) AS p, properties(hc) AS rel"""


# ---------------------------------------------------------------- task list and task configuration
def load_task(path, task_id):
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    hits = [t for t in doc.get("tasks", []) if t.get("task_id") == task_id]
    if len(hits) != 1:
        refuse(f"task list {path} has {len(hits)} entries for task_id={task_id}, exactly 1 is required")
    t = hits[0]
    for k in ("device_uid", "source_endpoint_uid", "target_endpoint_uid", "mapping_uids", "rule_uids"):
        if k not in t:
            refuse(f"task {task_id} has no field {k}")
    if not t["mapping_uids"] or len(set(t["mapping_uids"])) != len(t["mapping_uids"]):
        refuse(f"mapping_uids of task {task_id} are empty or repeated")
    ru = t["rule_uids"]
    if any(not (k.startswith("new") or k == "reused_existing") for k in ru):
        refuse(f"rule_uids of task {task_id} have keys other than new* and reused_existing")
    rules = sorted({u for k, v in ru.items() for u in v})
    return t, rules


# The functions below are copied from the project's task selection module; only messages are translated.
fail = refuse


def apply_task_selection(candidate_uids, listed_uids, task_id="?"):
    """candidate_uids: all candidate mapping uids found for the device and endpoint pair (no status filter).
    Returns (selected, outside); the selected set must equal the task list."""
    cand, listed = set(candidate_uids), set(listed_uids)
    selected = cand & listed
    missing = sorted(listed - cand)
    if missing:
        fail(f"task {task_id}: mappings of the task list are not among the candidates ({len(missing)} missing): {missing}")
    if selected != listed:
        fail(f"task {task_id}: selected mappings differ from the task list: extra {sorted(selected - listed)} missing {sorted(listed - selected)}")
    return sorted(selected), sorted(cand - listed)


def check_rule_set(used_rule_uids, listed_rule_uids, task_id="?"):
    used, listed = set(used_rule_uids), set(listed_rule_uids)
    if used != listed:
        fail(f"task {task_id}: rules used by the selected mappings differ from the task list: extra {sorted(used - listed)} "
             f"missing {sorted(listed - used)}")


def same(a, b):
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b or a == b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return float(a) == float(b)
    return a == b


PROFILE_BOOKKEEPING = {"uid", "name", "created_at", "created_batch", "source_kind", "review_status",
                       "source_ref", "notes", "description", "params_json"}
KEY_ALIASES = {"endpoint": "endpoint_url"}


def flat_profile(profile):
    pr = profile or {}
    top = {k: v for k, v in pr.items() if k not in PROFILE_BOOKKEEPING and v is not None}
    try:
        params = json.loads(pr.get("params_json") or "{}")
    except json.JSONDecodeError as ex:
        fail(f"params_json of DeploymentProfile {pr.get('uid')} cannot be parsed: {ex}")
    return top, params


def config_consistency(label, cfg, profile, task_params=None):
    """Compare one task configuration entry with the graph's DeploymentProfile. Returns {checked, conflicts, only_in_config}."""
    top, params = flat_profile(profile)
    checked, conflicts, only_cfg = [], [], []

    def cmp(key, cval, source):
        pk = KEY_ALIASES.get(key, key)
        hits = {}
        if pk in top: hits["profile"] = top[pk]
        if pk in params: hits["profile.params_json"] = params[pk]
        if not hits:
            return False
        for where, pv in hits.items():
            checked.append(f"{source}.{key}~{where}.{pk}")
            if not same(cval, pv):
                conflicts.append({"key": key, source: cval, where: pv, "profile_uid": (profile or {}).get("uid")})
        return True

    for k, v in (cfg or {}).items():
        if isinstance(v, (str, int, float, bool)):
            if not cmp(k, v, label):
                only_cfg.append(k)
            if k == "endpoint" and isinstance(v, str) and "://" in v:
                u = urlparse(v)
                cmp("host", u.hostname, f"{label}.endpoint")
                cmp("port", u.port, f"{label}.endpoint")
    if isinstance(params.get("endpoint_url"), str) and "://" in params["endpoint_url"]:
        u = urlparse(params["endpoint_url"])
        for key, val in (("host", u.hostname), ("port", u.port)):
            if key in top:
                checked.append(f"profile.params_json.endpoint_url.{key}~profile.{key}")
                if not same(val, top[key]):
                    conflicts.append({"key": key, "profile.params_json.endpoint_url": val,
                                      "profile": top[key], "profile_uid": profile.get("uid")})
    for k, v in (task_params or {}).items():
        val = v.get("value") if isinstance(v, dict) and "value" in v else v
        if not isinstance(val, (str, int, float, bool)):
            continue
        keys = [x for x in list(top) + list(params) if k == x or k.endswith("_" + x)]
        for x in sorted(set(keys)):
            cmp_val = top.get(x, params.get(x))
            where = "profile" if x in top else "profile.params_json"
            checked.append(f"task.parameters.{k}~{where}.{x}")
            if not same(val, cmp_val):
                conflicts.append({"key": k, "task.parameters": val, f"{where}.{x}": cmp_val,
                                  "profile_uid": (profile or {}).get("uid")})
    return {"checked": sorted(set(checked)), "conflicts": conflicts, "only_in_config": sorted(only_cfg)}


def check_read_groups(groups, source_addresses):
    """Read groups against the source bindings: the addresses covered by the groups must equal the task's source addresses."""
    covered, problems = set(), []
    for g in groups or []:
        n = g.get("register_count") if "register_count" in g else g.get("bit_count")
        if not isinstance(g.get("start_pdu"), int) or not isinstance(n, int) or n <= 0:
            problems.append(f"read group without start address or length: {g}")
            continue
        area = "coils" if g.get("kind") == "modbus_coil_groups" else "holding_registers"
        covered |= {(area, g["start_pdu"] + i) for i in range(n)}
    got = {(a, int(x)) for a, x in source_addresses}
    missing = sorted(got - covered)
    if missing:
        problems.append(f"source addresses outside every read group: {missing[:8]}")
    return problems


# ---------------------------------------------------------------- helper for the read group check
def source_addresses(directed):
    out = set()
    for d in directed:
        for i in d["inputs"]:
            b = i["binding"]
            try:
                area = (json.loads(b.get("binding_json") or "{}") or {}).get("area")
            except json.JSONDecodeError:
                area = None
            if area:
                out.add((area, b["address"]))
    return sorted(out)


# ---------------------------------------------------------------- build
def build(session, t, list_rules, task_cfg):
    one = lambda q, **kw: next(iter(session.run(q, **kw)), None)
    many = lambda q, **kw: list(session.run(q, **kw))
    tid = t["task_id"]
    side = {}
    for role, ep in (("source", t["source_endpoint_uid"]), ("target", t["target_endpoint_uid"])):
        rows = many(Q_ENDPOINT, v=ep)
        if len(rows) != 1:
            refuse(f"{role} endpoint uid={ep} matched {len(rows)} endpoints, exactly 1 is required")
        rec = one(Q_PROTOCOL, u=ep)
        if not rec:
            refuse(f"endpoint {ep} has no USES_PROTOCOL")
        prs = many(Q_PROFILE, u=ep)
        if len(prs) != 1:
            refuse(f"endpoint {ep} has {len(prs)} DeploymentProfile nodes, exactly 1 is required")
        profile = props(prs[0], "pr")
        if profile.get("client_id"):
            refuse("deployment profiles with client_id are not handled by this script")
        pv = profile.get("protocol_version")
        spec_docs, items = {}, []
        for r in many(Q_SPECS, pn=rec["p"]["name"]):
            sd = props(r, "s")
            if pv is not None and sd.get("spec_version") != pv:
                continue
            spec_docs[sd["uid"]] = sd
            it = props(r, "i")
            it.update(spec_uid=sd["uid"], spec_version=sd.get("spec_version"), spec_source_kind=sd.get("source_kind"))
            items.append(it)
        if not items:
            refuse(f"endpoint {ep}: no spec items left for protocol_version={pv!r}")
        side[role] = {"endpoint": props(rec, "e"), "protocol": props(rec, "p"), "profile": profile,
                      "storage_policy": props(rec, "sp"),
                      "protocol_specs": [spec_docs[k] for k in sorted(spec_docs)], "spec_items": items}
    se, te = t["source_endpoint_uid"], t["target_endpoint_uid"]
    if side["source"]["endpoint"]["endpoint_kind"] != "source_server":
        refuse(f"{se} is not a source_server")
    if side["target"]["endpoint"]["endpoint_kind"] != "storage_server":
        refuse(f"{te} is not a storage_server")

    cands = [dict(r) for r in many(Q_DEVICES)]
    hit = [c for c in cands if c["uid"] == t["device_uid"]]
    if not hit:
        refuse(f"device {t['device_uid']} is not in the graph; devices: {[c['uid'] for c in cands]}")
    device, duid = hit[0], t["device_uid"]
    top_points = [r["u"] for r in many(Q_TOP_POINTS, d=duid)]
    if not top_points:
        refuse(f"device {duid} has no HAS_POINT top-level point")

    # pre-check of every listed mapping and rule
    report = []
    for uid in t["mapping_uids"]:
        rec = one(Q_PREFLIGHT_MAPPING, u=uid, d=duid)
        if not rec or rec["u"] is None:
            refuse(f"task {tid}: mapping of the task list not found in the graph: {uid}")
        ins = [x for x in rec["ins"] if x[0] is not None]
        outs = [x for x in rec["outs"] if x[0] is not None]
        if rec["mode"] == "directed":
            bad_in = sorted({x[0] for x in ins if x[1] != se})
            bad_out = sorted({x[0] for x in outs if x[1] != te})
            if not ins or not outs or bad_in or bad_out:
                refuse(f"task {tid}: mapping {uid} does not belong to {se} -> {te}: {len(ins)} inputs, "
                       f"outside the source endpoint {bad_in}; {len(outs)} outputs, outside the target endpoint {bad_out}")
            if rec["n_top_out"] != len({x[0] for x in outs}):
                refuse(f"task {tid}: not every output binding of mapping {uid} REPRESENTS a top-level point of {duid}")
        report.append({"uid": uid, "mode": rec["mode"], "status": rec["status"],
                       "n_inputs": len({x[0] for x in ins}), "n_outputs": len({x[0] for x in outs})})
    for ru in list_rules:
        rec = one(Q_PREFLIGHT_RULE, u=ru)
        if not rec or rec["u"] is None:
            refuse(f"task {tid}: rule of the task list not found in the graph: {ru}")

    points = [{"mapping": props(r, "am"), "point": props(r, "pt"), "source_binding": props(r, "bs"),
               "target_binding": props(r, "bt")} for r in many(Q_POINT_MAPPINGS, d=duid, se=se, te=te)]
    raw_rows = [r.data() for r in many(Q_DIRECTED, d=duid, se=se, te=te)]

    # strict selection by the task list; knowledge status is checked separately
    cand = [r["am"]["uid"] for r in raw_rows] + [p["mapping"]["uid"] for p in points]
    sel, outside = apply_task_selection(cand, t["mapping_uids"], tid)
    rows = [r for r in raw_rows if r["am"]["uid"] in sel]
    points = [p for p in points if p["mapping"]["uid"] in sel]
    used_rules = {x["rule"]["uid"] for r in rows for x in r["rules"] if x.get("rule")}
    check_rule_set(used_rules, list_rules, tid)
    pend_m = sorted({r["am"]["uid"] for r in rows if r["am"].get("status") != "validated"}
                    | {p["mapping"]["uid"] for p in points if p["mapping"].get("status") != "validated"})
    pend_r = sorted({x["rule"]["uid"] for r in rows for x in r["rules"]
                     if x.get("rule") and x["rule"].get("validation_status") != "validated"})
    if (pend_m or pend_r) and not (MODE == "experiment" and INCLUDE_PENDING):
        refuse(f"task {tid} has mappings or rules not yet confirmed by a passing run, maps={pend_m} rules={pend_r}")

    directed = []
    for r in rows:
        am = r["am"]["uid"]
        directed.append({"mapping": dict(r["am"]), "top_level_point": dict(r["cp"]),
                         "inputs": order_key("SOURCE_INPUT", am, [dict(i) for i in r["inputs"]], "index"),
                         "outputs": order_key("TARGET_OUTPUT", am, [dict(o) for o in r["outputs"]], "index"),
                         "rules": order_key("USES_RULE", am, [dict(x) for x in r["rules"]], "order")})
    composite = []
    for cp in sorted({d["top_level_point"]["uid"] for d in directed}):
        comps = [{"point": dict(r["p"]), "rel": dict(r["rel"])} for r in many(Q_COMPONENTS, u=cp)]
        if comps:
            composite.append({"point_uid": cp, "components": order_key("HAS_COMPONENT", cp, comps, "index")})
    mapped = sorted({p["point"]["uid"] for p in points} | {d["top_level_point"]["uid"] for d in directed})
    for got in [p["point"] for p in points] + [d["top_level_point"] for d in directed]:
        if got.get("asset_id") != device["asset_id"]:
            refuse(f"point {got.get('uid')} has asset_id={got.get('asset_id')}, device has {device['asset_id']}")

    # task configuration against the deployment profiles of the graph
    params = (task_cfg.get("requirements") or {}).get("parameters") or {}
    sim = task_cfg["simulation_config"]
    cons = {"source": config_consistency("simulation_config.fixed_fixture", sim["fixed_fixture"],
                                         side["source"]["profile"], params),
            "target": config_consistency("simulation_config.target_program", sim["target_program"],
                                         side["target"]["profile"], params)}
    conflicts = cons["source"]["conflicts"] + cons["target"]["conflicts"]
    if conflicts:
        refuse(f"task {tid}: the task configuration conflicts with the DeploymentProfile in the graph or with "
               "the task parameters; neither side was replaced:\n" + json.dumps(conflicts, ensure_ascii=False, indent=1))
    addrs = source_addresses(directed)
    groups = (task_cfg.get("data_access") or {}).get("groups")
    if groups is not None and addrs:
        probs = check_read_groups(groups, addrs)
        if probs:
            refuse(f"task {tid}: read groups do not match the source bindings:\n" + json.dumps(probs, ensure_ascii=False, indent=1))

    desc = {"asset_id": device["asset_id"], "device_uid": duid, "source_endpoint_uid": se,
            "target_endpoint_uid": te, "language": LANGUAGE, "mode": MODE, "instance_tag": INSTANCE_TAG}
    meta = {"context_version": "1.4", "mode": MODE, "language": LANGUAGE,
            "source_endpoint": side["source"]["endpoint"]["name"], "target_endpoint": side["target"]["endpoint"]["name"],
            "source_endpoint_uid": se, "target_endpoint_uid": te, "device_uid": duid, "asset_id": device["asset_id"],
            "device_kind": device["device_kind"], "device_selection": "explicit", "top_level_points": top_points,
            "mapped_points": mapped, "skipped_points": [], "included_mapping_uids": pend_m,
            "included_rule_uids": pend_r, "instance_tag": INSTANCE_TAG, "instance_descriptor": desc,
            "runtime_identity_algorithm": "mm+role_code+sha256hex/v1", "runtime_identity_constraint_uids": {},
            "effective_protocol_version": {r: side[r]["profile"].get("protocol_version") for r in side},
            "selected_spec_uids": {r: [s["uid"] for s in side[r]["protocol_specs"]] for r in side},
            "out_of_task_points": [p for p in top_points if p not in mapped]}
    task_part = {"config_consistency": cons}
    if addrs:
        task_part["source_address_check"] = {"addresses": len(addrs), "read_groups_checked": bool(groups)}
    return {"meta": meta, "source": side["source"], "target": side["target"], "points": points,
            "directed_mappings": directed, "composite_points": composite, "task": task_part,
            "audit": {"task_selection": {"candidate_mapping_uids_outside_task": outside,
                                         "selected_mapping_uids": sel, "preflight": report}}}


# ---------------------------------------------------------------- compare
def entities(ctx):
    """uid -> properties, for each kind of entity of a task context."""
    e = {"mappings": {}, "bindings": {}, "rules": {}, "points": {}, "spec items": {}}
    for d in ctx["directed_mappings"]:
        e["mappings"][d["mapping"]["uid"]] = d["mapping"]
        e["points"][d["top_level_point"]["uid"]] = d["top_level_point"]
        for x in d["inputs"] + d["outputs"]:
            e["bindings"][x["binding"]["uid"]] = x["binding"]
        for r in d["rules"]:
            e["rules"][r["rule"]["uid"]] = r["rule"]
    for p in ctx["points"]:
        e["mappings"][p["mapping"]["uid"]] = p["mapping"]
        e["points"][p["point"]["uid"]] = p["point"]
        e["bindings"][p["source_binding"]["uid"]] = p["source_binding"]
        e["bindings"][p["target_binding"]["uid"]] = p["target_binding"]
    for c in ctx["composite_points"]:
        for x in c["components"]:
            e["points"][x["point"]["uid"]] = x["point"]
    for r in ("source", "target"):
        for i in ctx[r]["spec_items"]:
            e["spec items"][i["uid"]] = i
    return e


def compare(got, rec):
    rows, ok = [], True
    ge, re_ = entities(got), entities(rec)
    for kind in ge:
        same_ids = set(ge[kind]) == set(re_[kind])
        diff_props = [u for u in set(ge[kind]) & set(re_[kind]) if ge[kind][u] != re_[kind][u]]
        good = same_ids and not diff_props
        ok &= good
        rows.append((kind, f"{len(ge[kind])} / {len(re_[kind])}", "yes" if same_ids else "NO",
                     "yes" if not diff_props else f"NO ({len(diff_props)})"))
    print(f"{'entity':12} {'graph / record':>15} {'same uids':>10} {'same properties':>16}")
    for r in rows:
        print(f"{r[0]:12} {r[1]:>15} {r[2]:>10} {r[3]:>16}")
    print()
    print(f"{'part of the task context':40} {'equal to the record':>20}")
    parts = [("meta", got["meta"], rec["meta"]), ("source", got["source"], rec["source"]),
             ("target", got["target"], rec["target"]), ("points", got["points"], rec["points"]),
             ("directed_mappings", got["directed_mappings"], rec["directed_mappings"]),
             ("composite_points", got["composite_points"], rec["composite_points"]),
             ("audit.task_selection", got["audit"]["task_selection"], rec["audit"]["task_selection"])]
    parts += [(f"task.{k}", got["task"].get(k), rec["task"].get(k))
              for k in ("config_consistency", "source_address_check") if k in got["task"] or k in rec["task"]]
    for name, a, b in parts:
        eq = a == b
        ok &= eq
        print(f"{name:40} {'yes' if eq else 'NO':>20}")
    return ok


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--task", required=True, choices=sorted(EXAMPLES))
    ap.add_argument("--task-list", default=str(TASK_LIST), help="task list file (default: the one used in solving)")
    ap.add_argument("--task-config", help="task configuration: a task instance or a file with simulation_config, "
                                          "requirements.parameters and data_access (default: step 1 instance)")
    ap.add_argument("--out", help="output file (default: <example>/2_kg_query/retrieved_from_graph.json)")
    ap.add_argument("--compare", action="store_true", help="compare with the recorded full_task_context.json")
    a = ap.parse_args()
    ex = EXAMPLES[a.task]
    password = os.environ.get("NEO4J_PASSWORD")
    if not password:
        sys.exit("NEO4J_PASSWORD is not set")
    t, rules = load_task(a.task_list, a.task)
    cfg_doc = json.loads(Path(a.task_config or ex / "1_instance/task_instance.json").read_text(encoding="utf-8"))
    task_cfg = cfg_doc.get("task", cfg_doc)

    from neo4j import GraphDatabase
    uri = os.environ.get("NEO4J_URI", "bolt://127.0.0.1:7687")
    drv = GraphDatabase.driver(uri, auth=(os.environ.get("NEO4J_USER", "neo4j"), password))
    try:
        with drv.session() as s:
            got = build(s, t, rules, task_cfg)
    finally:
        drv.close()
    got = json.loads(json.dumps(got, ensure_ascii=False))
    out = Path(a.out or ex / "2_kg_query/retrieved_from_graph.json")
    text = json.dumps(got, ensure_ascii=False, indent=1, sort_keys=True) + "\n"
    out.write_text(text, encoding="utf-8")
    n = Counter({k: len(v) for k, v in entities(got).items()})
    print(f"task {a.task}: {len(got['directed_mappings'])} directed mappings, {len(got['points'])} point mappings, "
          f"{n['bindings']} bindings, {n['rules']} rules, {n['spec items']} spec items")
    shown = out.resolve().relative_to(REPO) if out.resolve().is_relative_to(REPO) else out.name
    print(f"written {shown} (sha256 {hashlib.sha256(text.encode()).hexdigest()[:16]})")
    if not a.compare:
        return 0
    rec = json.loads((ex / "2_kg_query/full_task_context.json").read_text(encoding="utf-8"))
    print(f"\ncompared with {(ex / '2_kg_query/full_task_context.json').relative_to(REPO)}\n")
    ok = compare(got, rec)
    print("\nall equal" if ok else "\ndifferences found")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
