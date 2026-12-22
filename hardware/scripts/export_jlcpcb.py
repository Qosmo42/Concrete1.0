#!/usr/bin/env python3
"""Deterministic JLCPCB Gerber + Excellon Drill + BOM + CPL exporter for KiCad 10.

Follows Bouni/kicad-jlcpcb-tools (fabrication.py + cpl_rotations_db.csv):
- Mid X / Mid Y computed from the soldered copper pads' bounding-box center (fixes J3 USB-C 1.46 mm offset).
- Bottom-layer rotation mirrored via (180.0 - raw_rot) % 360.0 before package offset correction.
- Package rotation offsets matched against JLCPCB pick-and-place library conventions.
- Includes all 69 SMD + 3 THT parts (J1, U4, U5) for 100% turnkey JLCPCB Standard PCBA assembly; excludes only mounting holes (H1..H4) and test points (TP*).
"""
import csv
import re
import zipfile
from pathlib import Path
import pcbnew

HW = Path("/home/vyzirac/git/ceiling-presence-sensor/hardware")
PCB_FILE = HW / "loxone-presence-sensor.kicad_pcb"
NET_FILE = HW / "loxone-presence-sensor.net"
JLC_DIR = HW / "jlcpcb"
GERBER_DIR = JLC_DIR / "gerbers"
ZIP_FILE = JLC_DIR / "loxone-presence-sensor-gerbers.zip"
BOM_FILE = JLC_DIR / "bom_jlcpcb.csv"
CPL_FILE = JLC_DIR / "cpl_jlcpcb.csv"

EXCLUDED_REFS = {"H1", "H2", "H3", "H4"}

# Package rotation rules (verified visually pixel-by-pixel against JLCPCB 2D/3D Component Placement preview!)
ROTATION_RULES = [
    (re.compile(r"^SOT-23"), -90),
    (re.compile(r"^(Texas_)?HTSS?OP-"), 270),
    (re.compile(r"^SOIC-"), 270),
    (re.compile(r"^D_SMA"), 180),
    (re.compile(r"^LED_0603"), 180),
    (re.compile(r"^ESP32-"), 0),
    (re.compile(r"^USB_C_Receptacle_HRO_TYPE-C-31-M-12"), 0),
    (re.compile(r"^Sensirion_SCD4x"), 0),
    (re.compile(r"^Sensirion_SGP41"), 0),
    (re.compile(r"^Vishay_VEML6030"), 0),
    (re.compile(r"^HiLink_HLK-LD2410C"), 180),
]


def is_soldered_pad(pad) -> bool:
    return pad.GetAttribute() != pcbnew.PAD_ATTRIB_NPTH and pad.IsOnCopperLayer()


def get_soldered_pad_center_mm(fp) -> tuple[float, float]:
    # Circular THT PIR (U4) has 3 asymmetric pins on a 5.08mm P.C.D. (pad bbox shifts Y by +1.27mm); use body origin!
    if str(fp.GetReference()) == "U4":
        pos = fp.GetPosition()
        return pcbnew.ToMM(pos.x), pcbnew.ToMM(pos.y)
    pads = [p for p in fp.Pads() if is_soldered_pad(p)]
    if not pads:
        pos = fp.GetPosition()
        return pcbnew.ToMM(pos.x), pcbnew.ToMM(pos.y)
    bbox = pads[0].GetBoundingBox()
    for p in pads[1:]:
        bbox.Merge(p.GetBoundingBox())
    c = bbox.GetCenter()
    return pcbnew.ToMM(c.x), pcbnew.ToMM(c.y)


def get_jlc_rotation(fp, pkg: str) -> float:
    rot = fp.GetOrientation().AsDegrees()
    if fp.GetLayer() != pcbnew.F_Cu:
        rot = (180.0 - rot) % 360.0
    else:
        rot = rot % 360.0
    for rx, offset in ROTATION_RULES:
        if rx.search(pkg):
            rot = (rot + offset) % 360.0
            break
    return rot


def export_gerbers_and_drill(board):
    GERBER_DIR.mkdir(parents=True, exist_ok=True)
    for old in GERBER_DIR.glob("*"):
        if old.is_file():
            old.unlink()

    pctl = pcbnew.PLOT_CONTROLLER(board)
    popt = pctl.GetPlotOptions()
    popt.SetOutputDirectory(str(GERBER_DIR))
    popt.SetPlotFrameRef(False)
    popt.SetPlotValue(False)
    popt.SetPlotReference(True)
    popt.SetSketchPadsOnFabLayers(False)
    popt.SetUseGerberProtelExtensions(True)
    popt.SetCreateGerberJobFile(True)
    popt.SetSubtractMaskFromSilk(True)
    popt.SetUseGerberX2format(True)
    popt.SetIncludeGerberNetlistInfo(True)
    popt.SetDrillMarksType(pcbnew.DRILL_MARKS_NO_DRILL_SHAPE)

    layers = [
        ("F_Cu", pcbnew.F_Cu, "Top copper"),
        ("In1_Cu", pcbnew.In1_Cu, "Inner 1 GND"),
        ("In2_Cu", pcbnew.In2_Cu, "Inner 2 +3V3"),
        ("B_Cu", pcbnew.B_Cu, "Bottom copper"),
        ("F_Paste", pcbnew.F_Paste, "Top paste"),
        ("B_Paste", pcbnew.B_Paste, "Bottom paste"),
        ("F_Silkscreen", pcbnew.F_SilkS, "Top silkscreen"),
        ("B_Silkscreen", pcbnew.B_SilkS, "Bottom silkscreen"),
        ("F_Mask", pcbnew.F_Mask, "Top mask"),
        ("B_Mask", pcbnew.B_Mask, "Bottom mask"),
        ("Edge_Cuts", pcbnew.Edge_Cuts, "Board outline"),
    ]
    for suffix, lyr, desc in layers:
        popt.SetSkipPlotNPTH_Pads(pcbnew.IsCopperLayer(lyr))
        pctl.SetLayer(lyr)
        pctl.OpenPlotfile(suffix, pcbnew.PLOT_FORMAT_GERBER, desc)
        pctl.PlotLayer()
    pctl.ClosePlot()

    drl = pcbnew.EXCELLON_WRITER(board)
    drl.SetOptions(False, False, pcbnew.VECTOR2I(0, 0), True)
    drl.SetFormat(True)
    drl.CreateDrillandMapFilesSet(str(GERBER_DIR), True, True)

    with zipfile.ZipFile(ZIP_FILE, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in sorted(GERBER_DIR.iterdir()):
            if f.is_file():
                zf.write(f, arcname=f.name)


def load_netlist_lcsc_map() -> dict[str, str]:
    txt = NET_FILE.read_text(encoding="utf-8")
    out = {}
    for m in re.finditer(r'\(comp\s+\(ref\s+"([^"]+)"\)([\s\S]*?)\(tstamps\s+"', txt):
        ref, body = m.group(1), m.group(2)
        ml = re.search(r'\(property\s+\(name\s+"LCSC"\)\s+\(value\s+"([^"]*)"\)', body)
        if ml:
            out[ref] = ml.group(1).strip()
    return out


def export_bom_and_cpl(board):
    JLC_DIR.mkdir(parents=True, exist_ok=True)
    net_lcsc = load_netlist_lcsc_map()
    # Group by (pkg, lcsc) so identical parts (e.g. C14663 100nF & 100nF_50V) never split into duplicate JLCPCB BOM lines!
    bom_groups: dict[tuple[str, str], tuple[str, list[str]]] = {}
    cpl_rows = []

    for fp in sorted(board.Footprints(), key=lambda item: item.GetReference()):
        ref = str(fp.GetReference())
        if ref in EXCLUDED_REFS or ref.startswith("TP"):
            continue
        val = str(fp.GetValue())
        pkg = str(fp.GetFPID().GetLibItemName())
        # Prefer freshly exported netlist LCSC (single source of truth from schematic!)
        props = dict(fp.GetProperties()) if hasattr(fp, "GetProperties") else {}
        lcsc = (net_lcsc.get(ref) or props.get("LCSC") or "").strip()
        if not lcsc or lcsc.startswith("DNP"):
            raise RuntimeError(f"SMD part {ref} ({val}) is missing a valid LCSC part number: {lcsc!r}")

        key = (pkg, lcsc)
        if key not in bom_groups:
            bom_groups[key] = (val, [ref])
        else:
            bom_groups[key][1].append(ref)

        cx, cy = get_soldered_pad_center_mm(fp)
        layer = "Top" if fp.GetLayer() == pcbnew.F_Cu else "Bottom"
        rot = get_jlc_rotation(fp, pkg)
        cpl_rows.append([ref, f"{cx:.4f}mm", f"{-cy:.4f}mm", layer, f"{rot:.1f}"])

    with open(BOM_FILE, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Comment", "Designator", "Footprint", "JLCPCB Part #"])
        for (pkg, lcsc), (val, refs) in sorted(bom_groups.items(), key=lambda kv: kv[1][1][0]):
            refs_sorted = sorted(refs)
            w.writerow([val, ",".join(refs_sorted), pkg, lcsc])

    with open(CPL_FILE, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Designator", "Mid X", "Mid Y", "Layer", "Rotation"])
        w.writerows(cpl_rows)

    print(f"Exported {len(bom_groups)} BOM lines ({sum(len(v[1]) for v in bom_groups.values())} total parts: SMD+THT) and {len(cpl_rows)} CPL rows.")


def main():
    board = pcbnew.LoadBoard(str(PCB_FILE))
    export_gerbers_and_drill(board)
    export_bom_and_cpl(board)
    print(f"Updated {ZIP_FILE.name}, {BOM_FILE.name}, {CPL_FILE.name}")


if __name__ == "__main__":
    main()
