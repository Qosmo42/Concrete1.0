from dtest import case, eq, run, sol

def V(t, sev, *items):
    return {"type": t, "severity": sev, "description": t, "items": [{"description": d} for d in items]}

REP = {
    "violations": [
        V("clearance", "error", "Pad 1 [GND] of R12 on F.Cu", "Track [Net-(D1-A)] on F.Cu"),
        V("clearance", "error", "Pad 2 of R12 on F.Cu", "Via [+5V] on B.Cu"),
        V("silk_overlap", "warning", "Reference field of C3", "Footprint U7"),
        V("courtyards_overlap", "error", "Footprint U7", "Footprint C3"),
        V("silk_overlap", "warning", "Footprint C3"),
        V("lib_footprint_mismatch", "ignore", "Footprint R12"),
        V("track_dangling", "warning", "Track [Net-(D1-A)] on B.Cu"),
    ],
    "unconnected_items": [{"type": "unconnected_items"}],
    "schematic_parity": [],
}

@case
def counts():
    r = sol().summarize_drc(REP)
    eq((r["errors"], r["warnings"], r["ignored"], r["unconnected"], r["parity"]), (3, 3, 1, 1, 0))

@case
def by_type_sorted():
    eq(sol().summarize_drc(REP)["by_type"], [["clearance", 2], ["silk_overlap", 2], ["courtyards_overlap", 1], ["track_dangling", 1]])

@case
def top_refs():
    eq(sol().summarize_drc(REP)["top_refs"], [["C3", 3], ["D1", 2], ["R12", 2]])

@case
def exit_code_fail():
    eq(sol().summarize_drc(REP)["exit_code"], 1)

@case
def exit_code_warnings_only_pass():
    rep = {"violations": [V("silk_overlap", "warning", "Footprint C3")], "unconnected_items": [], "schematic_parity": []}
    eq(sol().summarize_drc(rep)["exit_code"], 0)

@case
def parity_fails():
    rep = {"violations": [], "unconnected_items": [], "schematic_parity": [{"type": "missing_footprint"}]}
    r = sol().summarize_drc(rep); eq(r["exit_code"], 1); eq(r["parity"], 1)

@case
def empty_report():
    eq(sol().summarize_drc({"violations": [], "unconnected_items": [], "schematic_parity": []}),
       {"errors": 0, "warnings": 0, "ignored": 0, "unconnected": 0, "parity": 0, "by_type": [], "top_refs": [], "exit_code": 0})

@case
def missing_keys_treated_empty():
    eq(sol().summarize_drc({})["exit_code"], 0)

@case
def ref_regex_word_boundaries():
    rep = {"violations": [V("x", "error", "Pad 1 of SW10 near TP2 (net VCC3)")], "unconnected_items": [], "schematic_parity": []}
    eq(sol().summarize_drc(rep)["top_refs"], [["SW10", 1], ["TP2", 1], ["VCC3", 1]])

run()
