"""F. Technical writing & instruction following (all mechanically checked)."""
import re

from lqg.checks import E, F, I, LEN, N
from lqg.extract import fenced_blocks

CAT = "F. Technical writing & instruction following"
ITEMS = []

# ---------------------------------------------------------------- F01 strict JSON
f01 = {"id": "SCN-014", "title": "Intermittent ECT high resistance", "dtc": "P0116", "circuit": "B",
       "fault": {"type": "high_resistance", "location": "ECT signal wire between C210 and ECM", "resistance_ohms": 2200},
       "expected_readings": [
           {"test_point": "ECT signal at sensor connector", "condition": "cold engine", "volts": 3.85},
           {"test_point": "ECT signal at sensor connector", "condition": "hot engine", "volts": 1.12},
           {"test_point": "ECT ground to battery negative", "condition": "engine running", "volts": 0.03}],
       "difficulty": 3}
TOP = ["id", "title", "dtc", "circuit", "fault", "expected_readings", "difficulty"]
chk = [F("top-level keys exactly as schema", lambda o: set(o) == set(TOP)),
       F("fault keys exactly as schema", lambda o: set(o["fault"]) == {"type", "location", "resistance_ohms"}),
       {"path": "id", "op": "exact", "value": "SCN-014"},
       {"path": "title", "op": "exact", "value": "Intermittent ECT high resistance"},
       {"path": "dtc", "op": "exact", "value": "P0116"},
       {"path": "circuit", "op": "exact", "value": "B"},
       {"path": "fault.type", "op": "exact", "value": "high_resistance"},
       {"path": "fault.location", "op": "exact", "value": "ECT signal wire between C210 and ECM"},
       F("fault.resistance_ohms is the JSON number 2200",
         lambda o: type(o["fault"]["resistance_ohms"]) in (int, float) and o["fault"]["resistance_ohms"] == 2200),
       LEN("expected_readings", 3),
       F("difficulty is the JSON integer 3", lambda o: type(o["difficulty"]) is int and o["difficulty"] == 3)]
for i, r in enumerate(f01["expected_readings"]):
    chk.append(F(f"reading {i + 1} exact (keys, strings, number)",
                 lambda o, i=i, r=r: (set(o["expected_readings"][i]) == {"test_point", "condition", "volts"}
                                      and o["expected_readings"][i]["test_point"] == r["test_point"]
                                      and o["expected_readings"][i]["condition"] == r["condition"]
                                      and type(o["expected_readings"][i]["volts"]) in (int, float)
                                      and abs(o["expected_readings"][i]["volts"] - r["volts"]) < 1e-9)))
ITEMS.append({"id": "F01", "category": CAT, "title": "Strict JSON record from prose", "kind": "json",
              "require_strict": True, "golden": f01, "checks": chk, "prompt": """
Output ONLY a JSON object: no Markdown code fence, no text before or after it. It must match this schema exactly (no extra or missing keys; numbers must be JSON numbers, not strings):

{"id":"string","title":"string","dtc":"string","circuit":"A|B|C","fault":{"type":"open|short_to_ground|short_to_power|high_resistance","location":"string","resistance_ohms":0},"expected_readings":[{"test_point":"string","condition":"string","volts":0.0}],"difficulty":1}

Scenario to encode:
Scenario SCN-014, titled "Intermittent ECT high resistance", sets DTC P0116 on training circuit B. The fault is 2,200 Ω of extra series resistance located in the "ECT signal wire between C210 and ECM". Difficulty is medium (easy = 1, medium = 3, hard = 5). Expected readings, in this order, using these exact test-point and condition strings:
1. test point "ECT signal at sensor connector", condition "cold engine": 3.85 V
2. test point "ECT signal at sensor connector", condition "hot engine": 1.12 V
3. test point "ECT ground to battery negative", condition "engine running": 0.03 V
""".strip()})


# ---------------------------------------------------------------- text helpers
def words(t):
    return re.findall(r"[A-Za-z0-9][A-Za-z0-9'’.,%$–-]*", t)


def lines(t):
    return [ln.rstrip() for ln in t.strip().splitlines()]


def nonempty(t):
    return [ln for ln in lines(t) if ln.strip()]


def numbers(t):
    return re.findall(r"\d+(?:,\d{3})*(?:\.\d+)?", t)


def has_range(t, a, b, pct=True):
    pat = rf"{a}\s*%?\s*(?:-|–|—|to)\s*{b}\s*%" if pct else rf"\${a}\s*(?:-|–|—|to)\s*\$?{b}\b"
    return re.search(pat, t) is not None


# ---------------------------------------------------------------- F02 constrained email
ALLOWED_F02 = {"50", "36.2", "40.5", "52", "55", "34", "42", "500", "1,300", "1.9"}
f02_golden = """Subject: Parts GP update

Hi Writer A and Writer B,

Thanks for your work this month. Our shop goal is 50% parts GP. Writer A finished at 36.2% and Writer B at 40.5%.

- You both hit 52–55% on parts under $50, which is great.
- On parts from $50–$500 you were at 34–42%, against targets of 50–55%.
- One $1,300 part was sold at 1.9% GP.

Action: Next month, check the price on every part from $50–$500 against its target before the repair order closes."""
FORBIDDEN_F02 = ["blame", "fault", "failed", "careless", "disappoint"]


def _f02_body(t):
    return t


f02_checks = [
    F("first line is exactly 'Subject: Parts GP update'", lambda o: nonempty(o["text"])[0].strip() == "Subject: Parts GP update"),
    F("fewer than 120 words in total", lambda o: len(words(o["text"])) < 120, neg=True),
    F("mentions 'Writer A' and 'Writer B'", lambda o: "Writer A" in o["text"] and "Writer B" in o["text"]),
    F("fact: shop goal 50%", lambda o: re.search(r"\b50\s*%", o["text"]) is not None),
    F("fact: Writer A 36.2%", lambda o: "36.2%" in o["text"].replace(" %", "%")),
    F("fact: Writer B 40.5%", lambda o: "40.5%" in o["text"].replace(" %", "%")),
    F("fact: 52–55% on parts under $50", lambda o: has_range(o["text"], 52, 55) and "under $50" in o["text"]),
    F("fact: 34–42% on $50–$500", lambda o: has_range(o["text"], 34, 42) and has_range(o["text"], 50, 500, pct=False)),
    F("fact: targets 50–55%", lambda o: has_range(o["text"], 50, 55)),
    F("fact: $1,300 part at 1.9%", lambda o: "$1,300" in o["text"] and "1.9%" in o["text"].replace(" %", "%")),
    F("exactly three bullet lines starting '- '", lambda o: sum(1 for ln in lines(o["text"]) if ln.startswith("- ")) == 3),
    F("exactly one line starting 'Action:'", lambda o: sum(1 for ln in lines(o["text"]) if ln.strip().startswith("Action:")) == 1),
    F("last non-empty line starts with 'Action:'", lambda o: nonempty(o["text"])[-1].strip().startswith("Action:")),
    F("no numbers other than the given facts", lambda o: set(numbers(o["text"])) <= ALLOWED_F02, neg=True),
    F("no forbidden words (blame/fault/failed/careless/disappoint)",
      lambda o: not any(w in o["text"].lower() for w in FORBIDDEN_F02), neg=True),
]
ITEMS.append({"id": "F02", "category": CAT, "title": "Constrained shop email", "kind": "text", "golden": f02_golden,
              "checks": f02_checks, "prompt": """
Write a short email to two service writers, referred to only as "Writer A" and "Writer B". Use only these facts:
- Shop goal: 50% parts GP.
- Writer A: 36.2%. Writer B: 40.5%.
- Both writers achieve 52–55% on parts under $50.
- Both achieve 34–42% on parts from $50–$500, against targets of 50–55%.
- One $1,300 part was sold at 1.9% GP.

Format rules (checked mechanically):
1. The first line is exactly: Subject: Parts GP update
2. Fewer than 120 words in total, including the subject line.
3. Write every fact above with its numbers exactly as shown (percent sign attached, e.g. 36.2%; ranges as 52–55% and $50–$500).
4. Exactly three lines that start with "- " (bullets).
5. The final line starts with "Action:" and gives exactly one action for next month. No other line starts with "Action:".
6. Do not write any other numbers (no dates, counts, or invented metrics).
7. Keep it encouraging: do not use the words blame, fault, failed, careless, or disappoint.

Output only the email text.
""".strip()})

# ---------------------------------------------------------------- F03 kid card
ALLOWED_LONG = {"international", "satellites"}
f03_golden = """MISSION COMPLETE!
Great flying, space cadet! A satellite is always falling toward Earth. But it also zooms sideways so fast that it keeps missing the ground. The International Space Station goes all the way around Earth about every 90 minutes. Keep exploring!"""


def _body(t):
    nl = nonempty(t)
    return "\n".join(nl[1:])


f03_checks = [
    F("first line is exactly 'MISSION COMPLETE!'", lambda o: nonempty(o["text"])[0].strip() == "MISSION COMPLETE!"),
    F("body has at most 40 words", lambda o: 0 < len(words(_body(o["text"]))) <= 40),
    F("contains '90 minutes'", lambda o: "90 minutes" in o["text"]),
    F("contains 'falling'", lambda o: "falling" in o["text"].lower()),
    F("contains 'sideways'", lambda o: "sideways" in o["text"].lower()),
    F("the only number is 90", lambda o: set(numbers(o["text"])) == {"90"}),
    F("no word longer than 9 letters (except International/satellites)",
      lambda o: all(len(w) <= 9 or w.lower() in ALLOWED_LONG for w in re.findall(r"[A-Za-z]+", o["text"])), neg=True),
    F("ends with '!'", lambda o: o["text"].strip().endswith("!")),
    F("no emoji or markdown symbols (*, #, _)", lambda o: not re.search(r"[*#_]|[\U0001F300-\U0001FAFF]", o["text"]), neg=True),
]
ITEMS.append({"id": "F03", "category": CAT, "title": "Kid-friendly science card", "kind": "text", "golden": f03_golden,
              "checks": f03_checks, "prompt": """
Write a "mission complete" card for a space game for children aged 5-9, explaining why satellites stay up instead of falling straight down.

Rules (checked mechanically):
1. The first line is exactly: MISSION COMPLETE!
2. After that line, at most 40 words.
3. Explain the idea using the words "falling" and "sideways": a satellite is always falling toward Earth but moves sideways fast enough to keep missing the ground.
4. Include exactly one number: the International Space Station goes around Earth about every 90 minutes (write "90 minutes").
5. No word longer than 9 letters, except "International" and "satellites".
6. The text ends with an exclamation mark.
7. Plain text only: no emoji, no Markdown (*, #, _).

Output only the card text.
""".strip()})

# ---------------------------------------------------------------- F04 traceability
FR_TOPICS = {"DURATION_BOUNDS", "SEEDED_RANDOMNESS", "IMMEDIATE_STOP", "MAX_ACTIVE_OUTPUTS"}
NFR_TOPICS = {"TIMING_ACCURACY", "SAFE_STARTUP_OFF", "FAULT_LOGGING"}
REQ_IDS = [f"FR-INT-0{i}" for i in range(1, 5)] + [f"NFR-INT-0{i}" for i in range(1, 4)]
f04 = {"requirements": [], "tests": [], "traceability": []}
for rid, topic in zip(REQ_IDS, ["DURATION_BOUNDS", "SEEDED_RANDOMNESS", "IMMEDIATE_STOP", "MAX_ACTIVE_OUTPUTS",
                               "TIMING_ACCURACY", "SAFE_STARTUP_OFF", "FAULT_LOGGING"]):
    f04["requirements"].append({"id": rid, "type": "functional" if rid.startswith("FR") else "non_functional",
                                "topic": topic, "statement": f"The trainer shall satisfy {topic.lower()}."})
groups = [["FR-INT-01", "NFR-INT-01"], ["FR-INT-02"], ["FR-INT-03", "NFR-INT-02"], ["FR-INT-04"], ["NFR-INT-03"]]
for i, g in enumerate(groups, 1):
    f04["tests"].append({"id": f"TC-INT-0{i}", "verifies": g, "pass_criteria": "Observed behavior matches requirement."})
for rid in REQ_IDS:
    f04["traceability"].append({"requirement_id": rid,
                                "test_ids": [t["id"] for t in f04["tests"] if rid in t["verifies"]]})


def _reqs(o):
    return o["requirements"]


def _tests(o):
    return o["tests"]


f04_checks = [
    F("requirement IDs exactly FR-INT-01..04, NFR-INT-01..03 in order", lambda o: [r["id"] for r in _reqs(o)] == REQ_IDS),
    F("types match ID prefix", lambda o: all(r["type"] == ("functional" if r["id"].startswith("FR") else "non_functional")
                                             for r in _reqs(o))),
    F("functional topics are exactly the FR topic set",
      lambda o: sorted(r["topic"] for r in _reqs(o) if r["id"].startswith("FR")) == sorted(FR_TOPICS)),
    F("non-functional topics are exactly the NFR topic set",
      lambda o: sorted(r["topic"] for r in _reqs(o) if r["id"].startswith("NFR")) == sorted(NFR_TOPICS)),
    F("every statement contains 'shall' and has <= 30 words",
      lambda o: all(" shall " in f" {r['statement']} " and len(r["statement"].split()) <= 30 for r in _reqs(o))),
    F("4-7 tests with IDs TC-INT-01.. consecutive",
      lambda o: 4 <= len(_tests(o)) <= 7 and [t["id"] for t in _tests(o)] == [f"TC-INT-{i:02d}" for i in range(1, len(_tests(o)) + 1)]),
    F("tests only reference existing requirement IDs",
      lambda o: all(t["verifies"] and set(t["verifies"]) <= set(REQ_IDS) for t in _tests(o))),
    F("every requirement verified by at least one test",
      lambda o: set(REQ_IDS) <= {v for t in _tests(o) for v in t["verifies"]}),
    F("traceability has one row per requirement, in order",
      lambda o: [r["requirement_id"] for r in o["traceability"]] == REQ_IDS),
    F("traceability test_ids match the tests' verifies lists exactly",
      lambda o: all(sorted(r["test_ids"]) == sorted(t["id"] for t in _tests(o) if r["requirement_id"] in t["verifies"])
                    for r in o["traceability"])),
    F("every test has non-empty pass_criteria", lambda o: all(isinstance(t.get("pass_criteria"), str) and t["pass_criteria"].strip()
                                                              for t in _tests(o))),
]
ITEMS.append({"id": "F04", "category": CAT, "title": "Requirements and traceability package", "kind": "json",
              "golden": f04, "checks": f04_checks, "prompt": """
Write a requirements and test package for an "intermittent fault" feature on an electronics training board (the board randomly switches a fault on and off to train students).

Rules:
- Exactly 7 requirements, IDs in this order: FR-INT-01, FR-INT-02, FR-INT-03, FR-INT-04, NFR-INT-01, NFR-INT-02, NFR-INT-03.
- type is "functional" for FR-* and "non_functional" for NFR-*.
- Each requirement has a topic. The four FR requirements use each of these topics once: DURATION_BOUNDS, SEEDED_RANDOMNESS, IMMEDIATE_STOP, MAX_ACTIVE_OUTPUTS. The three NFR requirements use each of these once: TIMING_ACCURACY, SAFE_STARTUP_OFF, FAULT_LOGGING.
- Each statement contains the word "shall" and is at most 30 words.
- Between 4 and 7 tests, IDs TC-INT-01, TC-INT-02, ... consecutive. Each test lists the requirement IDs it verifies (only IDs that exist) and has non-empty pass_criteria.
- Every requirement is verified by at least one test.
- traceability has one row per requirement in requirement order, and its test_ids must list exactly the tests whose verifies includes that requirement.

Return JSON:
{"requirements":[{"id":"FR-INT-01","type":"functional","topic":"...","statement":"..."}],"tests":[{"id":"TC-INT-01","verifies":["FR-INT-01"],"pass_criteria":"..."}],"traceability":[{"requirement_id":"FR-INT-01","test_ids":["TC-INT-01"]}]}
""".strip()})

# ---------------------------------------------------------------- F05 CSV transform
rows = [
    {"part_number": "BRK-1042", "qty": 2, "cost": 38.20, "retail": 74.99},
    {"part_number": "FLT-0007", "qty": 6, "cost": 4.15, "retail": 11.49},
    {"part_number": "ALT-5521", "qty": 1, "cost": 212.00, "retail": 389.00},
    {"part_number": "SNS-3310", "qty": 0, "cost": 61.00, "retail": 129.99},
    {"part_number": "BLT-0880", "qty": 3, "cost": 18.75, "retail": 41.97},
    {"part_number": "AAA-0001", "qty": 3, "cost": 18.75, "retail": 41.97},
    {"part_number": "PMP-2201", "qty": 1, "cost": 95.40, "retail": 96.90},
]
out = []
for r in rows:
    if r["qty"] <= 0:
        continue
    gp = round((r["retail"] - r["cost"]) * r["qty"], 2)
    pct = round((r["retail"] - r["cost"]) / r["retail"] * 100 + 1e-9, 1)
    out.append((r["part_number"], r["qty"], gp, pct))
out.sort(key=lambda x: (-x[2], x[0]))
HEADER = "part_number,qty,gp,gp_pct"
EXPECTED = [f"{p},{q},{g:.2f},{c:.1f}" for p, q, g, c in out]
f05_golden = "```csv\n" + HEADER + "\n" + "\n".join(EXPECTED) + "\n```"


def _csv_lines(o):
    t = o["text"]
    blocks = [b for l, b in fenced_blocks(t) if l in ("csv", "")]
    body = blocks[-1] if blocks else t
    return [ln.strip().replace(" ", "") for ln in body.strip().splitlines() if ln.strip()]


f05_checks = [F("header line exact", lambda o: _csv_lines(o)[0] == HEADER),
              F(f"exactly {len(EXPECTED)} data rows", lambda o: len(_csv_lines(o)) - 1 == len(EXPECTED))]
for i, exp in enumerate(EXPECTED):
    f05_checks.append(F(f"row {i + 1} == {exp}", lambda o, i=i, exp=exp: _csv_lines(o)[i + 1] == exp))
import json as _json  # noqa: E402

ITEMS.append({"id": "F05", "category": CAT, "title": "Data transform to exact CSV", "kind": "text", "golden": f05_golden,
              "checks": f05_checks, "prompt": f"""
Convert this JSON into CSV.

{_json.dumps(rows, indent=1)}

Rules:
- Skip rows with qty 0.
- gp = (retail - cost) × qty, formatted with exactly 2 decimals.
- gp_pct = (retail - cost) / retail × 100, rounded half-up to 1 decimal, formatted with exactly 1 decimal.
- Header line exactly: {HEADER}
- Sort by gp descending; break ties by part_number ascending.
- No currency symbols, no quoting, no spaces, no trailing commas.

Output only the CSV inside one ```csv code block.
""".strip()})
