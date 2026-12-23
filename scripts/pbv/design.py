"""Design system of the generated validation report (generic: no brand, no customer colours).

Turns the ``design`` tokens of ``templates/validation-report/layout.json`` (colours, fonts, radius) into PBIR objects:
page background, card surfaces, KPI cards, tables, slicers, shapes and a report theme.

Every property name used here was checked against the official catalog (``powerbi-report-author formatting
describe-object``) and every literal is encoded the way ``powerbi-report-author expr encode`` does it
(``tests/test_design.py`` compares both when the CLI is installed). Standard library only.
"""
from __future__ import annotations

import hashlib
import json
from typing import Any, Dict, List, Optional

THEME_SCHEMA = ("https://raw.githubusercontent.com/microsoft/powerbi-desktop-samples/main/"
                "Report%20Theme%20JSON%20Schema/reportThemeSchema-2.160.json")

REQUIRED_COLORS = ("canvas", "surface", "line", "ink", "muted", "primary", "onPrimary", "onPrimaryMuted", "accent",
                   "tableHeader", "tableAlt", "grid", "noteFill", "noteLine", "noteInk")
REQUIRED_FONTS = ("body", "heading", "mono")


# --------------------------------------------------------------------------------------------- literal encoders
def lit(value: str) -> Dict[str, Any]:
    return {"expr": {"Literal": {"Value": value}}}


def string(s: str) -> Dict[str, Any]:
    return lit("'" + s.replace("'", "''") + "'")


def num(n: float) -> Dict[str, Any]:
    return lit(f"{n:g}D")


def integer(n: int) -> Dict[str, Any]:
    return lit(f"{int(n)}L")


def boolean(b: bool) -> Dict[str, Any]:
    return lit("true" if b else "false")


def color(hex_color: str) -> Dict[str, Any]:
    return {"solid": {"color": {"expr": {"Literal": {"Value": "'" + hex_color + "'"}}}}}


def _is_hex(c: str) -> bool:
    return isinstance(c, str) and len(c) == 7 and c[0] == "#" and all(ch in "0123456789abcdefABCDEF" for ch in c[1:])


def validate_tokens(tokens: Dict[str, Any]) -> List[str]:
    """Return a list of problems (empty = valid)."""
    bad: List[str] = []
    colors, fonts = tokens.get("colors", {}), tokens.get("fonts", {})
    for k in REQUIRED_COLORS:
        if k not in colors:
            bad.append(f"missing colour '{k}'")
        elif not _is_hex(colors[k]):
            bad.append(f"colour '{k}' is not #RRGGBB: {colors[k]!r}")
    for k in REQUIRED_FONTS:
        if not fonts.get(k):
            bad.append(f"missing font '{k}'")
    for i, c in enumerate(tokens.get("dataColors", [])):
        if not _is_hex(c):
            bad.append(f"dataColors[{i}] is not #RRGGBB: {c!r}")
    if len(tokens.get("dataColors", [])) < 4:
        bad.append("dataColors needs at least 4 colours")
    if not isinstance(tokens.get("radius", 8), (int, float)):
        bad.append("radius must be a number")
    return bad


class Design:
    def __init__(self, tokens: Dict[str, Any], scale: float = 1.0):
        if not (isinstance(scale, (int, float)) and 0.25 <= scale <= 4):
            raise ValueError("scale must be a number between 0.25 and 4")
        self.scale = float(scale)
        problems = validate_tokens(tokens)
        if problems:
            raise ValueError("invalid design tokens: " + "; ".join(problems))
        self.tokens = tokens
        self.c = tokens["colors"]
        self.f = tokens["fonts"]
        self.radius = self.s(tokens.get("radius", 8))

    def s(self, n: float):
        """Scale a design size (px / pt) with the page: the tokens are written for a 1280-px-wide page; a larger page keeps the same
        proportions. Whole numbers stay integers so a scale of 1 writes exactly what it always wrote."""
        v = n * self.scale
        return int(v) if float(v).is_integer() else round(v, 1)

    # ------------------------------------------------------------------------------------ container (all visuals)
    @staticmethod
    def alt_text(text: str) -> Dict[str, Any]:
        """Accessible description read by screen readers (container object ``general.altText``)."""
        return {"general": [{"properties": {"altText": string(text)}}]}

    def surface(self, title: Optional[str] = None, pad=None, alt: Optional[str] = None) -> Dict[str, Any]:
        """White rounded card with a hairline border, a soft shadow and a small muted title. ``alt`` (default: the title) is its alt text."""
        top, right, bottom, left = (self.s(x) for x in (pad or (6, 12, 10, 12)))
        vco: Dict[str, Any] = {
            "background": [{"properties": {"show": boolean(True), "color": color(self.c["surface"]), "transparency": num(0)}}],
            "border": [{"properties": {"show": boolean(True), "color": color(self.c["line"]), "radius": num(self.radius), "width": num(self.s(1))}}],
            "dropShadow": [{"properties": {"show": boolean(True), "preset": string("Custom"), "position": string("Outer"),
                                           "color": color(self.c["ink"]), "transparency": num(90), "shadowBlur": num(self.s(8)),
                                           "shadowDistance": num(self.s(2)), "angle": num(90), "shadowSpread": num(0)}}],
            "padding": [{"properties": {"top": num(top), "right": num(right), "bottom": num(bottom), "left": num(left)}}],
        }
        if title:
            vco["title"] = [{"properties": {"show": boolean(True), "text": string(title), "heading": string("Normal"),
                                            "fontColor": color(self.c["muted"]), "fontSize": num(self.s(10)), "bold": boolean(True),
                                            "fontFamily": string(self.f["body"]), "alignment": string("left")}}]
        if alt or title:
            vco.update(self.alt_text(alt or title))
        return vco

    def bare(self, name: str) -> Dict[str, Any]:
        """Decorative shape: no title shown (the title text is only the accessible name)."""
        return {"title": [{"properties": {"show": boolean(False), "text": string(name)}}], **self.alt_text(name)}

    # ------------------------------------------------------------------------------------ KPI cards
    def card(self, kind: str) -> Dict[str, Any]:
        """kind='value' -> big number with an accent bar; kind='text' -> wrapped semibold text."""
        big = kind == "value"
        value = {"show": boolean(True), "fontFamily": string(self.f["heading"]), "fontSize": num(self.s(32 if big else 14)),
                 "bold": boolean(False), "fontColor": color(self.c["primary"] if big else self.c["ink"]),
                 "horizontalAlignment": string("left"), "textWrap": boolean(not big), "showBlankAs": string("—")}
        o: Dict[str, Any] = {
            "label": [{"properties": {"show": boolean(False)}, "selector": {"id": "default"}}],
            "value": [{"properties": value, "selector": {"id": "default"}}],
            "fillCustom": [{"properties": {"show": boolean(False)}, "selector": {"id": "default"}}],
            "outline": [{"properties": {"show": boolean(False)}, "selector": {"id": "default"}}],
        }  # NB: card padding is a CONTAINER property (see surface()); the card's own objects have no padding
        if big:
            o["accentBar"] = [{"properties": {"show": boolean(True), "position": string("Left"), "color": color(self.c["accent"]),
                                              "width": num(self.s(4))}, "selector": {"id": "default"}}]
        return o

    # ------------------------------------------------------------------------------------ tables
    def table(self, mono: bool = False, wrap: bool = True, columns: str = "fixed", column_width: int = 170, big: bool = False) -> Dict[str, Any]:
        """columns='grow' -> the (single) column fills the card; 'fixed' -> every column has the same width, which keeps the
        header-to-number gap small when the columns are chosen at run time by a field parameter (their types are unknown)."""
        body_font = self.f["mono"] if mono else self.f["body"]
        headers = {"fontFamily": string(self.f["heading"]), "fontSize": num(self.s(10)), "bold": boolean(False),
                   "fontColor": color(self.c["ink"]), "backColor": color(self.c["tableHeader"]),
                   "alignment": string("Left"), "wordWrap": boolean(False)}  # one line: a long metric name used as a header must not make the header row tall
        if columns == "grow":
            headers["columnAdjustment"] = string("growToFit")
        else:
            headers.update({"columnAdjustment": string("fixedWidth"), "customColumnWidth": boolean(True), "defaultColumnWidth": num(self.s(column_width))})
        return {
            "columnHeaders": [{"properties": headers}],
            "values": [{"properties": {"fontFamily": string(self.f["heading"] if big else body_font), "fontSize": num(self.s(12 if big else (11 if mono else 10))),
                                       "fontColorPrimary": color(self.c["primary"] if big else self.c["ink"]), "fontColorSecondary": color(self.c["primary"] if big else self.c["ink"]),
                                       "backColorPrimary": color(self.c["tableAlt"] if mono else self.c["surface"]), "backColorSecondary": color(self.c["tableAlt"]),
                                       "wordWrap": boolean(wrap)}}],
            "grid": [{"properties": {"gridVertical": boolean(False), "gridHorizontal": boolean(True),
                                     "gridHorizontalColor": color(self.c["grid"]), "gridHorizontalWeight": num(self.s(1)),
                                     "rowPadding": num(self.s(6 if mono else 4))}}],
        }

    # ------------------------------------------------------------------------------------ slicers
    def slicer(self) -> Dict[str, Any]:
        """The card title already names the slicer, so its own header is hidden."""
        return {
            "header": [{"properties": {"show": boolean(False)}}],
            "items": [{"properties": {"fontFamily": string(self.f["body"]), "textSize": num(self.s(11)), "fontColor": color(self.c["ink"])}}],
        }

    # ------------------------------------------------------------------------------------ shapes with text
    def shape(self, role: str, text: Optional[str] = None) -> Dict[str, Any]:
        """role: band | heading | subheading | note. Text lives in the shape itself (catalog-validated 'text' object)."""
        c, f = self.c, self.f
        spec = {
            "band": dict(fill=c["primary"], line=None, rounded=False),
            "heading": dict(fill=None, line=None, rounded=False, size=20, family=f["heading"], ink=c["onPrimary"], left=16, bottom=0),
            "subheading": dict(fill=None, line=None, rounded=False, size=10, family=f["body"], ink=c["onPrimaryMuted"], left=16, bottom=0),
            "note": dict(fill=c["noteFill"], line=c["noteLine"], rounded=True, size=9, family=f["body"], ink=c["noteInk"], left=12, bottom=0),
        }[role]
        o: Dict[str, Any] = {
            "shape": [{"properties": {"tileShape": string("rectangleRounded" if spec["rounded"] else "rectangle"),
                                      **({"rectangleRoundedCurve": integer(self.radius)} if spec["rounded"] else {})}}],
            "rotation": [{"properties": {"shapeAngle": lit("0L")}}],
        }
        if spec["fill"]:
            o["fill"] = [{"properties": {"show": boolean(True), "fillColor": color(spec["fill"]), "transparency": num(0)}, "selector": {"id": "default"}}]
        else:
            o["fill"] = [{"properties": {"show": boolean(False)}}]
        if spec["line"]:
            o["outline"] = [{"properties": {"show": boolean(True), "lineColor": color(spec["line"]), "weight": num(self.s(1)), "transparency": num(0)},
                             "selector": {"id": "default"}}]
        else:
            o["outline"] = [{"properties": {"show": boolean(False)}}]
        if text and "family" in spec:  # the plain 'band' role carries no text
            o["text"] = [{"properties": {"show": boolean(True)}},
                         {"properties": {"text": string(text), "fontFamily": string(spec["family"]), "fontSize": num(self.s(spec["size"])),
                                         "fontColor": color(spec["ink"]), "horizontalAlignment": string("left"),
                                         "verticalAlignment": string("middle"), "leftMargin": integer(self.s(spec["left"])),
                                         "rightMargin": integer(self.s(spec["left"]))}, "selector": {"id": "default"}}]
        return o

    # ------------------------------------------------------------------------------------ page navigator (in the header band)
    def navigator(self, pages: int = 2, show_hidden: bool = False) -> Dict[str, Any]:
        """Tab-like buttons on the dark header: translucent when idle, white when it is the current page.
        State selectors (default / hover / selected) are the ones the official catalog lists for pageNavigator."""
        c, f = self.c, self.f

        def fill(state: str, rgb: str, transparency: int) -> Dict[str, Any]:
            return {"properties": {"show": boolean(True), "fillColor": color(rgb), "transparency": num(transparency)}, "selector": {"id": state}}

        def text(state: str, ink: str, family: str) -> Dict[str, Any]:
            return {"properties": {"show": boolean(True), "fontFamily": string(family), "fontSize": num(self.s(10)), "fontColor": color(ink),
                                   "horizontalAlignment": string("center"), "verticalAlignment": string("middle")}, "selector": {"id": state}}

        o = {
            "layout": [{"properties": {"orientation": lit("0D"), "rowCount": integer(1), "columnCount": integer(max(1, pages)), "cellPadding": integer(self.s(6))}}],
            "shape": [{"properties": {"tileShape": string("rectangleRounded"), "rectangleRoundedCurve": integer(self.radius)}}],
            "fill": [fill("default", "#FFFFFF", 88), fill("hover", "#FFFFFF", 72), fill("selected", c["surface"], 0)],
            "text": [text("default", c["onPrimaryMuted"], f["body"]), text("hover", c["onPrimary"], f["body"]), text("selected", c["primary"], f["heading"])],
            "outline": [{"properties": {"show": boolean(False)}}],
        }
        if show_hidden:  # pages hidden from the report's tab list still get a button
            o["pages"] = [{"properties": {"showHiddenPages": boolean(True)}}]
        return o

    # ------------------------------------------------------------------------------------ page / report / theme
    def page(self) -> Dict[str, Any]:
        return {"background": [{"properties": {"color": color(self.c["canvas"]), "transparency": num(0)}}]}

    @staticmethod
    def report_objects() -> Dict[str, Any]:
        """Hide the filter pane: the tool is driven by its own slicers (shape verified in a Desktop-authored report)."""
        return {"outspacePane": [{"properties": {"expanded": boolean(False), "visible": boolean(False)}}]}

    def theme(self) -> Dict[str, Any]:
        c, f = self.c, self.f
        return {
            "$schema": THEME_SCHEMA,
            "name": self.theme_file_name(),  # Power BI refuses a theme whose "name" differs from the registered file name
            "dataColors": list(self.tokens["dataColors"]),
            "foreground": c["ink"], "firstLevelElements": c["ink"], "secondLevelElements": c["muted"],
            "thirdLevelElements": c["line"], "fourthLevelElements": c["muted"],
            "background": c["surface"], "backgroundLight": c["tableHeader"], "backgroundNeutral": c["canvas"], "secondaryBackground": c["canvas"],
            "tableAccent": c["accent"],
            "good": self.tokens.get("status", {}).get("good", "#2E9E6B"),
            "neutral": self.tokens.get("status", {}).get("neutral", "#E5A823"),
            "bad": self.tokens.get("status", {}).get("bad", "#D64545"),
            "textClasses": {
                "callout": {"fontSize": self.s(28), "fontFace": f["heading"], "color": c["primary"]},
                "title": {"fontSize": self.s(12), "fontFace": f["heading"], "color": c["ink"]},
                "header": {"fontSize": self.s(11), "fontFace": f["heading"], "color": c["ink"]},
                "label": {"fontSize": self.s(10), "fontFace": f["body"], "color": c["muted"]},
            },
        }

    def theme_file_name(self) -> str:
        """Deterministic: the same tokens always produce the same file (idempotent re-runs)."""
        h = hashlib.sha1(json.dumps(self.tokens, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()[:10]
        base = "".join(ch for ch in self.tokens.get("name", "Validation") if ch.isalnum()) or "Validation"
        return f"{base}-{h}.json"
