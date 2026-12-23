"""Write the Power BI report definition (PBIR): three pages.

    python -I scripts/model/build_report.py [--schemas <dir with the PBIR JSON schemas>]

  1. Production overview: where production is going (by county, over time),
     which operators account for it and whether concentration is changing,
     and which leases are declining faster than their peers.
  2. Operator statement: a drill-through page. Right-click an operator anywhere
     and drill through to its production by county, lease and month.
  3. Data quality: what the rules found, filing completeness, and the
     reconciliation of RRC's county split against its lease totals.

With --schemas, every file written is validated against Microsoft's published
PBIR JSON schemas (github.com/microsoft/json-schemas, fabric/item/report/definition)
and the script fails on any error.
"""
import argparse
import json
import pathlib
import shutil

ROOT = pathlib.Path(__file__).resolve().parents[2]
REPORT = ROOT / "powerbi" / "MineralProduction.Report"
SCHEMA = "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/{}/schema.json"
W, H = 1280, 720


def lit(value):
    """A formatting literal: strings are quoted, booleans and numbers are not."""
    if isinstance(value, bool):
        v = "true" if value else "false"
    elif isinstance(value, (int, float)):
        v = f"{value}D"
    else:
        v = "'" + str(value).replace("'", "''") + "'"
    return {"expr": {"Literal": {"Value": v}}}


def measure(table, name):
    return {"Measure": {"Expression": {"SourceRef": {"Entity": table}}, "Property": name}}


def column(table, name):
    return {"Column": {"Expression": {"SourceRef": {"Entity": table}}, "Property": name}}


def proj(field, display=None):
    kind = "Measure" if "Measure" in field else "Column"
    ref = f'{field[kind]["Expression"]["SourceRef"]["Entity"]}.{field[kind]["Property"]}'
    p = {"field": field, "queryRef": ref, "nativeQueryRef": field[kind]["Property"]}
    if display:
        p["displayName"] = display
    return p


def visual(name, kind, x, y, w, h, roles, title, sort=None, objects=None, z=0, show_title=True):
    v = {
        "visualType": kind,
        "query": {"queryState": {role: {"projections": items} for role, items in roles.items()}},
        "visualContainerObjects": {
            "title": [{"properties": {"show": lit(show_title), "text": lit(title)}}],
            "subTitle": [{"properties": {"show": lit(False)}}],
        },
        "drillFilterOtherVisuals": True,
    }
    if sort:
        field, direction = sort
        v["query"]["sortDefinition"] = {"sort": [{"field": field, "direction": direction}], "isDefaultSort": False}
    if objects:
        v["objects"] = objects
    return {
        "$schema": SCHEMA.format("visualContainer/2.13.0"),
        "name": name,
        "position": {"x": x, "y": y, "z": z, "width": w, "height": h, "tabOrder": z},
        "visual": v,
    }


# Vertical layout shared by every page (the page is 1280 x 720).
HEADER_Y, HEADER_H = 4, 84
CARD_Y, CARD_H = 94, 96
ROW1_Y = 196
ROW2_END = 712


def header(name, field, title, z):
    """Page title (the visual's title) over a one-line text measure (its value)."""
    return visual(name, "card", 16, HEADER_Y, 900, HEADER_H, {"Values": [proj(field, title)]}, title,
                  objects={"labels": [{"properties": {"fontSize": lit(11)}}],
                           "categoryLabels": [{"properties": {"show": lit(False)}}]}, z=z)


def slicer(name, field, title, z):
    return visual(name, "slicer", 932, HEADER_Y, 332, HEADER_H, {"Values": [proj(field)]}, title,
                  objects={"data": [{"properties": {"mode": lit("Dropdown")}}],
                           "header": [{"properties": {"show": lit(False)}}]}, z=z)


def card(name, x, field, label, z):
    """A KPI: the value, with the label underneath (no title above, so the value has room)."""
    return visual(name, "card", x, CARD_Y, 300, CARD_H, {"Values": [proj(field, label)]}, label, z=z,
                  show_title=False, objects={"labels": [{"properties": {"labelDisplayUnits": lit(1)}}]})


def table_objects(widths, totals=True):
    """Fixed column widths (queryRef -> px), wrapped headers and one-line rows, so a
    table shows as many rows as it can and never needs a horizontal scrollbar."""
    objects = {
        "columnHeaders": [{"properties": {"wordWrap": lit(True)}}],
        "values": [{"properties": {"wordWrap": lit(False)}}],
        "columnWidth": [{"properties": {"value": lit(px)}, "selector": {"metadata": ref}}
                        for ref, px in widths.items()],
    }
    if not totals:
        objects["total"] = [{"properties": {"totals": lit(False)}}]
    return objects


MILLIONS = {"valueAxis": [{"properties": {"labelDisplayUnits": lit(1000000)}}]}

P = "Production"
BOE12 = measure(P, "BOE Last 12 Months")


def overview():
    row1_h = 206
    row2_y = ROW1_Y + row1_h + 8
    row2_h = ROW2_END - row2_y
    return [
        header("dataThrough", measure(P, "Data Through"),
               "West Texas mineral production in the 19 counties holding Permanent University Fund lands", 1),
        slicer("countySlicer", column("County", "County"), "County", 2),
        card("kpiBoe12", 16, BOE12, "BOE, last 12 complete months", 3),
        card("kpiBoeChange", 332, measure(P, "BOE Last 12M vs Prior %"), "Change vs prior 12 months", 4),
        card("kpiTop5", 648, measure(P, "Top 5 Operator Share (Last 12M)"), "Top-5 operator share, 12 months", 5),
        card("kpiFiling", 964, measure(P, "Filing Progress (Newest Month)"), "Newest month filed vs typical", 6),
        visual("boeOverTime", "lineChart", 16, ROW1_Y, 620, row1_h,
               {"Category": [proj(column("Date", "Month Start"))],
                "Y": [proj(measure(P, "BOE (Complete Months)"), "BOE")]},
               "1. Where is production going? Monthly BOE since 1993, complete months only", z=7,
               objects=MILLIONS),
        visual("boeByCounty", "clusteredBarChart", 644, ROW1_Y, 620, row1_h,
               {"Category": [proj(column("County", "County"))], "Y": [proj(BOE12, "BOE, last 12 months")]},
               "1. By county: BOE over the last 12 complete months", sort=(BOE12, "Descending"), z=8,
               objects=MILLIONS),
        visual("operatorTable", "tableEx", 16, row2_y, 440, row2_h,
               {"Values": [proj(column("Operator", "Operator")),
                           proj(BOE12, "BOE, last 12 months"),
                           proj(measure(P, "Operator Share (Last 12M)"), "Share")]},
               "2. Which operators? (right-click to drill)", sort=(BOE12, "Descending"), z=9,
               objects=table_objects({"Operator.Operator": 206, "Production.BOE Last 12 Months": 112,
                                      "Production.Operator Share (Last 12M)": 70})),
        visual("concentration", "lineChart", 464, row2_y, 356, row2_h,
               {"Category": [proj(column("Date", "Year"))],
                "Y": [proj(measure(P, "Top 5 Operator Share"), "Top-5 operator share")]},
               "2. Top-5 operator share, by year", z=10),
        visual("decliners", "tableEx", 828, row2_y, 436, row2_h,
               {"Values": [proj(column("Lease", "Lease Name")),
                           proj(column("Lease", "Primary County"), "County"),
                           proj(measure("Lease Decline", "Scored Decline %"), "Decline"),
                           proj(measure("Lease Decline", "Peer Median %"), "Peer median"),
                           proj(measure("Lease Decline", "Decline vs Peers"), "vs peers")]},
               "3. Leases declining faster than their peers",
               sort=(measure("Lease Decline", "Decline vs Peers"), "Ascending"), z=11,
               objects=table_objects({"Lease.Lease Name": 128, "Lease.Primary County": 62,
                                      "Lease Decline.Scored Decline %": 60, "Lease Decline.Peer Median %": 62,
                                      "Lease Decline.Decline vs Peers": 60}, totals=False)),
    ]


def operator_statement():
    return [
        header("operatorName", measure(P, "Selected Operator"), "Operator statement", 1),
        slicer("yearSlicer", column("Date", "Year"), "Years (none selected = all)", 2),
        card("opBoe12", 16, BOE12, "BOE, last 12 complete months", 3),
        card("opShare", 332, measure(P, "Operator Share (Last 12M)"), "Share of PUF BOE, 12 months", 4),
        card("opLeases", 648, measure(P, "Active Leases"), "Producing leases (years shown)", 5),
        card("opBoeSel", 964, measure(P, "BOE"), "BOE in the selected years", 6),
        visual("opTrend", "lineChart", 16, ROW1_Y, 1248, 188,
               {"Category": [proj(column("Date", "Month Start"))],
                "Y": [proj(measure(P, "BOE (Complete Months)"), "BOE")]},
               "Monthly BOE, complete months only", z=7),
        visual("opMatrix", "pivotTable", 16, 392, 1248, 320,
               {"Rows": [proj(column("County", "County")), proj(column("Lease", "Lease Name")),
                         proj(column("Date", "Year-Month"))],
                "Values": [proj(measure(P, "Oil (BBL)")), proj(measure(P, "Condensate (BBL)")),
                           proj(measure(P, "Gas Well Gas (MCF)")), proj(measure(P, "Casinghead Gas (MCF)")),
                           proj(measure(P, "BOE"))]},
               "Production by county, lease and month (expand a row for detail)", z=8),
    ]


def data_quality():
    rules = "DQ Rules"
    rec = "Reconciliation by Year"
    row1_h = 320
    row2_y = ROW1_Y + row1_h + 8
    row2_h = ROW2_END - row2_y
    return [
        header("dqHeader", measure(P, "Data Through"), "Data quality: what the rules found in the source", 1),
        card("dqRecon", 16, measure(rec, "Reconciliation Agreement %"), "County split = RRC lease totals", 2),
        card("dqFiled", 332, measure(P, "Reporting Completeness %"), "Expected lease-months filed", 3),
        card("dqSpikes", 648, measure(P, "Spike-Flagged Rows"), "Spike flags in PUF counties", 4),
        card("dqFiling", 964, measure(P, "Filing Progress (Newest Month)"), "Newest month filed vs typical", 5),
        visual("dqRules", "tableEx", 16, ROW1_Y, 760, row1_h,
               {"Values": [proj(column(rules, "Rule")), proj(column(rules, "Name")), proj(column(rules, "Action")),
                           proj(column(rules, "Rows Checked")), proj(column(rules, "Rows Failed")),
                           proj(column(rules, "Share Failed"))]},
               "The rules, and what each found in this build", sort=(column(rules, "Rule"), "Ascending"), z=6,
               objects=table_objects({f"{rules}.Rule": 50, f"{rules}.Name": 230, f"{rules}.Action": 95,
                                      f"{rules}.Rows Checked": 110, f"{rules}.Rows Failed": 100,
                                      f"{rules}.Share Failed": 95}, totals=False)),
        visual("dqReconTable", "tableEx", 784, ROW1_Y, 480, row1_h,
               {"Values": [proj(column(rec, "Year")), proj(column(rec, "Lease-Months")),
                           proj(column(rec, "Volumes Differ")), proj(column(rec, "One Table Only, Zero Volume"))]},
               "Reconciliation by year (DQ08)", sort=(column(rec, "Year"), "Descending"), z=7,
               objects=table_objects({f"{rec}.Year": 60, f"{rec}.Lease-Months": 110,
                                      f"{rec}.Volumes Differ": 100, f"{rec}.One Table Only, Zero Volume": 150})),
        visual("dqCompleteness", "lineChart", 16, row2_y, 620, row2_h,
               {"Category": [proj(column("Date", "Year"))],
                "Y": [proj(measure(P, "Reporting Completeness %"), "Filed")]},
               "Share of expected lease-months with a filed report, by year (DQ06)", z=8),
        visual("dqFilingTrend", "lineChart", 644, row2_y, 620, row2_h,
               {"Category": [proj(column("Date", "Month Start"))],
                "Y": [proj(measure("Filing Progress", "Filing Ratio (Month)"), "Filing ratio")]},
               "Filed reports vs the prior 12-month median: the newest months fill in late", z=9),
    ]


def mobile_layout(visuals):
    """Phone layout (320 px wide): everything stacked, KPI cards two to a row."""
    out, y, pending_card = {}, 0, None
    for v in visuals:
        kind = v["visual"]["visualType"]
        if kind == "card" and v["name"] not in ("dataThrough", "operatorName", "dqHeader"):
            if pending_card is None:
                pending_card = v["name"]
                out[v["name"]] = {"x": 0, "y": y, "width": 160, "height": 90}
            else:
                out[v["name"]] = {"x": 160, "y": y, "width": 160, "height": 90}
                pending_card = None
                y += 90
            continue
        if pending_card is not None:
            pending_card = None
            y += 90
        h = {"card": 80, "slicer": 60, "lineChart": 220, "clusteredBarChart": 260}.get(kind, 280)
        out[v["name"]] = {"x": 0, "y": y, "width": 320, "height": h}
        y += h
    for i, pos in enumerate(out.values()):
        pos["z"] = i
    return out


DRILL_FILTER = "drillOperator"
PAGES = [
    ("overview", "Production overview", overview, {}),
    ("operatorStatement", "Operator statement", operator_statement, {
        "type": "Drillthrough",
        "visibility": "HiddenInViewMode",
        "filterConfig": {"filters": [{"name": DRILL_FILTER, "field": column("Operator", "Operator"),
                                      "type": "Categorical", "howCreated": "Drillthrough"}]},
        "pageBinding": {"name": "operatorDrillthrough", "type": "Drillthrough",
                        "parameters": [{"name": "operatorParam", "boundFilter": DRILL_FILTER,
                                        "fieldExpr": column("Operator", "Operator")}]},
    }),
    ("dataQuality", "Data quality", data_quality, {}),
]


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, indent=2) + "\n", encoding="utf-8", newline="\n")
    return path


def validate(files, schema_dir):
    from jsonschema import Draft7Validator
    from referencing import Registry, Resource

    base = pathlib.Path(schema_dir)
    web = "https://developer.microsoft.com/json-schemas/fabric/item/report/definition/"
    resources = []
    for p in base.rglob("*.json"):
        doc = json.loads(p.read_text(encoding="utf-8"))
        res = Resource.from_contents(doc)
        # Register under the URL its path implies (what relative $refs resolve
        # to) and under its own $id (which does not always match the file name).
        resources.append((web + p.relative_to(base).as_posix(), res))
        if "$id" in doc:
            resources.append((doc["$id"], res))
    registry = Registry().with_resources(resources)
    errors = 0
    checked = 0
    for kind, path in files:
        if kind is None:
            continue
        schema = json.loads((base / kind / "schema.json").read_text(encoding="utf-8"))
        validator = Draft7Validator(schema, registry=registry)
        checked += 1
        for e in validator.iter_errors(json.loads(path.read_text(encoding="utf-8"))):
            errors += 1
            print(f"INVALID {path.relative_to(ROOT)}: {e.message} at {list(e.absolute_path)}")
    if errors:
        raise SystemExit(f"{errors} schema error(s)")
    print(f"all {checked} report definition files are valid against the PBIR schemas")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--schemas", help="directory containing the PBIR schema tree, for validation")
    ap.add_argument("--theme-dir", default=r"C:\Program Files\Microsoft Power BI Desktop\bin\WebView2Resources"
                                           r"\minerva\sharedresources\BaseThemes",
                    help="Power BI Desktop's bundled base themes")
    ap.add_argument("--active-page", choices=[p[0] for p in PAGES], default=PAGES[0][0],
                    help="page the report opens on (for screenshots)")
    ap.add_argument("--drill-operator", metavar="NAME",
                    help="preset the operator statement's drill-through filter to one operator, as a right-click "
                         "drill-through would (for screenshots; the committed report leaves it empty)")
    args = ap.parse_args()
    if args.drill_operator:
        # Export to PDF skips hidden pages, so a screenshot build shows the page.
        PAGES[1][3].pop("visibility")
        drill = PAGES[1][3]["filterConfig"]["filters"][0]
        drill["filter"] = {"Version": 2, "From": [{"Name": "o", "Entity": "Operator", "Type": 0}],
                           "Where": [{"Condition": {"In": {
                               "Expressions": [{"Column": {"Expression": {"SourceRef": {"Source": "o"}},
                                                           "Property": "Operator"}}],
                               "Values": [[{"Literal": {"Value": "'" + args.drill_operator.replace("'", "''") + "'"}}]]
                           }}}]}

    definition = REPORT / "definition"
    if definition.exists():
        shutil.rmtree(definition)
    files = [(None, write(REPORT / "definition.pbir", {
        "$schema": "https://developer.microsoft.com/json-schemas/fabric/item/report/definitionProperties/2.0.0/schema.json",
        "version": "4.0",
        "datasetReference": {"byPath": {"path": "../MineralProduction.SemanticModel"}},
    }))]
    files.append(("versionMetadata/1.0.0", write(definition / "version.json", {
        "$schema": SCHEMA.format("versionMetadata/1.0.0"), "version": "2.0.0"})))

    # Base theme: the newest one Power BI Desktop ships, copied into the report the
    # same way Desktop does when it saves a project.
    themes = sorted(pathlib.Path(args.theme_dir).glob("Fluent2-CY*.json"))
    if not themes:
        raise SystemExit(f"no Fluent2 base theme found in {args.theme_dir}")
    theme = themes[-1]
    static = REPORT / "StaticResources" / "SharedResources" / "BaseThemes"
    if static.parent.parent.exists():
        shutil.rmtree(static.parent.parent)
    static.mkdir(parents=True)
    shutil.copyfile(theme, static / theme.name)
    files.append(("report/3.3.0", write(definition / "report.json", {
        "$schema": SCHEMA.format("report/3.3.0"),
        "themeCollection": {"baseTheme": {
            "name": theme.stem,
            "reportVersionAtImport": {"visual": "2.13.0", "report": "3.3.0", "page": "2.1.0"},
            "type": "SharedResources"}},
        "resourcePackages": [{"name": "SharedResources", "type": "SharedResources", "items": [
            {"name": theme.stem, "path": f"BaseThemes/{theme.name}", "type": "BaseTheme"}]}],
    })))
    files.append(("pagesMetadata/1.1.0", write(definition / "pages" / "pages.json", {
        "$schema": SCHEMA.format("pagesMetadata/1.1.0"), "pageOrder": [p[0] for p in PAGES],
        "activePageName": args.active_page})))
    for name, display, build, extra in PAGES:
        page = {"$schema": SCHEMA.format("page/2.1.0"), "name": name, "displayName": display,
                "displayOption": "FitToPage", "height": H, "width": W} | extra
        files.append(("page/2.1.0", write(definition / "pages" / name / "page.json", page)))
        visuals = build()
        mobile = mobile_layout(visuals)
        for v in visuals:
            pos = v["position"]
            assert pos["x"] + pos["width"] <= W and pos["y"] + pos["height"] <= H, v["name"]
            folder = definition / "pages" / name / "visuals" / v["name"]
            files.append(("visualContainer/2.13.0", write(folder / "visual.json", v)))
            files.append(("visualContainerMobileState/2.8.0", write(folder / "mobile.json", {
                "$schema": SCHEMA.format("visualContainerMobileState/2.8.0"), "position": mobile[v["name"]]})))
    print(f"wrote {len(files)} files under {REPORT.relative_to(ROOT)} ({len(PAGES)} pages)")
    if args.schemas:
        validate(files, args.schemas)


if __name__ == "__main__":
    main()
