#!/usr/bin/env python3
"""Check that the six steps of each example refer to each other. Read only, no network.

Usage: python check_trace.py     (exit code 0 when every check passes, 1 otherwise)

For every mapping of a task it checks that the mapping uid is in
  step 1  1_instance/task_instance.json (directed_mappings or points),
  step 2  2_kg_query/full_task_context.json, the recorded context,
  step 3  3_prompt/artifact_manifest.json (task.mapping_uids) and 3_prompt/prompt_converter.txt,
and that its target address is used in
  step 4  the final converter, 4_llm/versions/<final>/converter.py
          (OPC UA: the identifier after "s=" as a string literal; S7: the byte offset as a number),
  step 5  5_verification/assertions.csv (a values_all_points row for that target) and the final
          5_verification/rounds/<final>/verify_report.json (values passed, target never mismatched).
It then recomputes these hashes:
  - content hash of the recorded context = manifest context_sha256 = context_sha256_consumed of each program
    = audit.content_sha256 of the context;
  - SHA-256 of the two prompt files = prompt_sha256 of the manifest;
  - each program of each version = the code extracted from the model reply that produced it, or the same
    file as in the previous version if that program was not corrected;
  - manifest source_sha256 = the programs of v0;
  - the programs in 6_run/suite = the final version given in example_m2u_b/6_run/demo_inputs.json.
"""
import csv, hashlib, json, re, sys
from pathlib import Path

REPO = Path(__file__).resolve().parent
EXAMPLES = {"M2U-B": REPO / "example_m2u_b", "U2S-B": REPO / "example_u2s_b"}
ROLES = {"converter": "prompt_converter.txt", "storage_server": "prompt_target_server.txt"}
FAILS = []


def load(p):
    return json.loads(Path(p).read_text(encoding="utf-8"))


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def content_sha256(ctx):
    body = {k: v for k, v in ctx.items() if k != "audit"}
    return hashlib.sha256(json.dumps(body, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
                          .encode("utf-8")).hexdigest()


def extract_code(text, lang):  # as in 4_llm/call_llm.py
    m = re.search(rf"```(?:{lang}|c\+\+|python3?)?\s*\n(.*?)```", text, re.S)
    code = m.group(1) if m else text
    code = code.strip("\n")
    if not code.strip():
        raise ValueError("empty reply")
    return code + "\n"


def mark(ok, what):
    if not ok:
        FAILS.append(what)
    return "yes" if ok else "NO"


def target_of(mapping):
    b = mapping["outputs"][0]["binding"]
    if b.get("address_notation") == "s7_db_byte_address":
        j = json.loads(b["binding_json"])
        return {"address": b["address"], "code": rf"\b{j['byte_offset']}\b",
                "assert": f"DB{j['db_number']} byte {j['byte_offset']} ", "report": f"{j['db_number']}/{j['byte_offset']}"}
    ident = b["address"].split(";s=", 1)[1]
    return {"address": b["address"], "code": re.escape(f'"{ident}"'), "assert": b["address"], "report": b["address"]}


def report_ok(rep, key):
    if not rep or rep.get("status") != "passed" or not rep["checks"].get("values_all_points", {}).get("passed"):
        return False
    known = set((rep.get("observations") or {}).get("target_nodes") or {})
    known |= {v["location"] for v in ((rep.get("observations") or {}).get("target_locations") or {}).values()}
    bad = set()
    for r in rep["rounds"]:
        bad |= set(r.get("mismatched_nodes") or []) | set(r.get("mismatched_locations") or [])
    type_ev = (rep["checks"].get("address_and_type") or {}).get("evidence") or {}
    type_ok = type_ev[key].get("passed") if isinstance(type_ev, dict) and key in type_ev and isinstance(type_ev[key], dict) else True
    return key in known and key not in bad and bool(type_ok)


def check_task(task, ex, demo):
    final = demo["tasks"][task]["version"]
    inst = load(ex / "1_instance/task_instance.json")
    ctx = load(ex / "2_kg_query/full_task_context.json")
    man = load(ex / "3_prompt/artifact_manifest.json")
    prompt = (ex / "3_prompt/prompt_converter.txt").read_text(encoding="utf-8")
    code = (ex / f"4_llm/versions/{final}/converter.py").read_text(encoding="utf-8")
    with open(ex / "5_verification/assertions.csv", encoding="utf-8", newline="") as f:
        rows = [r for r in csv.DictReader(f) if r["check"] == "values_all_points"]
    rep_p = ex / f"5_verification/rounds/{final}/verify_report.json"
    rep = load(rep_p) if rep_p.exists() else None
    in1 = {m["mapping"]["uid"] for m in inst["directed_mappings"]} | {p["mapping"]["uid"] for p in inst["points"]}
    in2 = {m["mapping"]["uid"]: m for m in ctx["directed_mappings"]}
    in2.update({p["mapping"]["uid"]: p for p in ctx["points"]})
    print(f"\n{task}: {len(in2)} mappings in the recorded context, final version {final}\n")
    head = ("mapping", "1 inst", "2 ctx", "3 plan", "3 prompt", "4 code", "5 assert", "5 report", "target address")
    print(f"{head[0]:42} " + " ".join(f"{h:>8}" for h in head[1:-1]) + f"  {head[-1]}")
    for uid in sorted(set(in2) | in1):
        m = in2.get(uid)
        t = target_of(m) if m and "outputs" in m else None
        cells = [mark(uid in in1, f"{task} {uid} step 1"), mark(m is not None, f"{task} {uid} step 2"),
                 mark(uid in man["task"]["mapping_uids"], f"{task} {uid} step 3 manifest"),
                 mark(uid in prompt, f"{task} {uid} step 3 prompt"),
                 mark(bool(t) and re.search(t["code"], code) is not None, f"{task} {uid} step 4"),
                 mark(bool(t) and any(r["target"].startswith(t["assert"]) for r in rows), f"{task} {uid} step 5 assertion"),
                 mark(bool(t) and report_ok(rep, t["report"]), f"{task} {uid} step 5 report")]
        print(f"{uid.split(':')[-1]:42} " + " ".join(f"{c:>8}" for c in cells) + f"  {t['address'] if t else '-'}")

    print()
    checks = []
    c = content_sha256(ctx)
    checks.append(("content hash of the context = manifest context_sha256", c == man["context_sha256"]))
    checks.append(("= audit.content_sha256 of the context", c == ctx["audit"]["content_sha256"]))
    for a in man["artifacts"]:
        checks.append((f"= context_sha256_consumed of {a['role']} in the manifest", c == a["context_sha256_consumed"]))
    for a in man["artifacts"]:
        checks.append((f"SHA-256 of 3_prompt/{ROLES[a['role']]} = manifest prompt_sha256 of {a['role']}",
                       sha(ex / "3_prompt" / ROLES[a["role"]]) == a["prompt_sha256"]))
    for a in man["artifacts"]:
        checks.append((f"manifest source_sha256 of {a['role']} = versions/v0/{a['role']}.py",
                       sha(ex / f"4_llm/versions/v0/{a['role']}.py") == a["source_sha256"]))
    produced = {}
    for d in sorted((ex / "4_llm/model_calls").iterdir()):
        m = re.fullmatch(r"req\d+_(converter|target_server)_(initial|correction_(v\d+))", d.name)
        role = "converter" if m.group(1) == "converter" else "storage_server"
        ver = m.group(3) or "v0"
        raw = (d / "response_raw.txt").read_bytes().decode("utf-8")
        same = extract_code(raw, "python").encode("utf-8") == (ex / f"4_llm/versions/{ver}/{role}.py").read_bytes()
        produced[(ver, role)] = d.name
        checks.append((f"versions/{ver}/{role}.py = code extracted from {d.name}", same))
    vers = sorted(p.name for p in (ex / "4_llm/versions").iterdir() if p.is_dir())
    for prev, ver in zip(vers, vers[1:]):
        for role in ROLES:
            if (ver, role) not in produced:
                checks.append((f"versions/{ver}/{role}.py = versions/{prev}/{role}.py (not corrected)",
                               sha(ex / f"4_llm/versions/{ver}/{role}.py") == sha(ex / f"4_llm/versions/{prev}/{role}.py")))
    for role in ROLES:
        checks.append((f"6_run/suite/{role}.py = versions/{final}/{role}.py = demo_inputs.json",
                       sha(ex / f"6_run/suite/{role}.py") == sha(ex / f"4_llm/versions/{final}/{role}.py")
                       == demo["tasks"][task]["sha256"][role]))
    for name, ok in checks:
        print(f"  {mark(ok, f'{task} {name}'):>3}  {name}")


def main():
    demo = load(REPO / "example_m2u_b/6_run/demo_inputs.json")
    for task, ex in EXAMPLES.items():
        check_task(task, ex, demo)
    print("\nall checks passed" if not FAILS else f"\n{len(FAILS)} checks failed:\n  " + "\n  ".join(FAILS))
    return 0 if not FAILS else 1


if __name__ == "__main__":
    sys.exit(main())
