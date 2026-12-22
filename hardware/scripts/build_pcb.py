#!/usr/bin/env python3
"""Build 50mm 4-layer circular KiCad 10 PCB for Loxone DIY Presence Sensor + Freerouting v2.6.0."""
import math
import re
from pathlib import Path
import pcbnew

HW = Path("/home/vyzirac/git/ceiling-presence-sensor/hardware")
NET_FILE = HW / "loxone-presence-sensor.net"
PCB_FILE = HW / "loxone-presence-sensor.kicad_pcb"
DSN_FILE = HW / "loxone-presence-sensor.dsn"
FP_SYS = Path("/app/extensions/Library/footprints")
FP_LOCAL = HW / "loxone_presence.pretty"

MM = 1_000_000
CX, CY = 100.0, 100.0
R_BOARD = 25.0


def pt(x: float, y: float) -> pcbnew.VECTOR2I:
    return pcbnew.VECTOR2I(int(round(x * MM)), int(round(y * MM)))


def iter_sexpr_blocks(txt: str, head: str):
    needle = f"({head}"
    pos = 0
    n = len(txt)
    while True:
        idx = txt.find(needle, pos)
        if idx < 0:
            break
        if idx + len(needle) < n and txt[idx + len(needle)] not in " \t\r\n)":
            pos = idx + len(needle)
            continue
        depth = 0
        in_str = False
        esc = False
        end = idx
        for i in range(idx, n):
            ch = txt[i]
            if in_str:
                if esc:
                    esc = False
                elif ch == "\\":
                    esc = True
                elif ch == '"':
                    in_str = False
            else:
                if ch == '"':
                    in_str = True
                elif ch == "(":
                    depth += 1
                elif ch == ")":
                    depth -= 1
                    if depth == 0:
                        end = i + 1
                        break
        yield txt[idx:end]
        pos = end


def parse_netlist(path: Path):
    txt = path.read_text()
    comps = {}
    for blk in iter_sexpr_blocks(txt, "comp"):
        m_ref = re.search(r'\(ref\s+"([^"]+)"\)', blk)
        if not m_ref:
            continue
        ref = m_ref.group(1)
        val = re.search(r'\(value\s+"([^"]*)"\)', blk)
        fp = re.search(r'\(footprint\s+"([^"]*)"\)', blk)
        lcsc = re.search(r'\(property\s+\(name\s+"LCSC"\)\s+\(value\s+"([^"]*)"\)\)', blk)
        mpn = re.search(r'\(property\s+\(name\s+"MPN"\)\s+\(value\s+"([^"]*)"\)\)', blk)
        comps[ref] = {
            "value": val.group(1) if val else "",
            "footprint": fp.group(1) if fp else "",
            "lcsc": lcsc.group(1) if lcsc else "",
            "mpn": mpn.group(1) if mpn else "",
        }
    nets = {}
    for blk in iter_sexpr_blocks(txt, "net"):
        m_code = re.search(r'\(code\s+"(\d+)"\)', blk)
        m_name = re.search(r'\(name\s+"([^"]+)"\)', blk)
        if not (m_code and m_name):
            continue
        nodes = re.findall(r'\(node\s+\(ref\s+"([^"]+)"\)\s+\(pin\s+"([^"]+)"\)', blk)
        nets[m_name.group(1)] = {"code": int(m_code.group(1)), "nodes": nodes}
    return comps, nets


def load_fp(fp_id: str) -> pcbnew.FOOTPRINT:
    lib, name = fp_id.split(":", 1)
    lib_dir = str(FP_LOCAL) if lib == "loxone_presence" else str(FP_SYS / f"{lib}.pretty")
    fp = pcbnew.FootprintLoad(lib_dir, name)
    if fp is None:
        raise RuntimeError(f"Failed to load footprint {fp_id} from {lib_dir}")
    return fp


def add_edge_circle(board, cx, cy, r, width=0.15):
    c = pcbnew.PCB_SHAPE(board)
    c.SetShape(pcbnew.SHAPE_T_CIRCLE)
    c.SetLayer(pcbnew.Edge_Cuts)
    c.SetCenter(pt(cx, cy))
    c.SetEnd(pt(cx + r, cy))
    c.SetWidth(int(width * MM))
    board.Add(c)


def add_thermal_slot_arc(board, cx, cy, r_mid, half_w, a_start_deg, a_end_deg):
    r_in = r_mid - half_w
    r_out = r_mid + half_w
    a1 = math.radians(a_start_deg)
    a2 = math.radians(a_end_deg)
    amid = (a1 + a2) / 2.0

    def arc(p_start, p_mid, p_end):
        s = pcbnew.PCB_SHAPE(board)
        s.SetShape(pcbnew.SHAPE_T_ARC)
        s.SetLayer(pcbnew.Edge_Cuts)
        s.SetArcGeometry(pt(*p_start), pt(*p_mid), pt(*p_end))
        s.SetWidth(int(0.15 * MM))
        board.Add(s)

    def xy(r, a):
        return (cx + r * math.cos(a), cy + r * math.sin(a))

    arc(xy(r_out, a1), xy(r_out, amid), xy(r_out, a2))
    arc(xy(r_in, a2), xy(r_in, amid), xy(r_in, a1))
    c1x, c1y = xy(r_mid, a1)
    cap1_mid = (c1x + half_w * math.cos(a1 - math.pi / 2), c1y + half_w * math.sin(a1 - math.pi / 2))
    arc(xy(r_in, a1), cap1_mid, xy(r_out, a1))
    c2x, c2y = xy(r_mid, a2)
    cap2_mid = (c2x + half_w * math.cos(a2 + math.pi / 2), c2y + half_w * math.sin(a2 + math.pi / 2))
    arc(xy(r_out, a2), cap2_mid, xy(r_in, a2))


def add_track(board, net, layer, p1, p2, width_mm, locked=False):
    if abs(p1[0] - p2[0]) < 1e-4 and abs(p1[1] - p2[1]) < 1e-4:
        return
    t = pcbnew.PCB_TRACK(board)
    t.SetStart(pt(*p1))
    t.SetEnd(pt(*p2))
    t.SetWidth(int(round(width_mm * MM)))
    t.SetLayer(layer)
    t.SetNet(net)
    if locked:
        t.SetLocked(True)
    board.Add(t)


def add_poly_track(board, net, layer, pts_list, width_mm, locked=False):
    for a, b in zip(pts_list, pts_list[1:]):
        add_track(board, net, layer, a, b, width_mm, locked=locked)


def add_via(board, net, x, y, dia_mm=0.55, drill_mm=0.28, locked=False):
    v = pcbnew.PCB_VIA(board)
    v.SetPosition(pt(x, y))
    v.SetWidth(int(round(dia_mm * MM)))
    v.SetDrill(int(round(drill_mm * MM)))
    v.SetViaType(pcbnew.VIATYPE_THROUGH)
    v.SetNet(net)
    if locked:
        v.SetLocked(True)
    board.Add(v)


def add_silk_text(board, text, x, y, layer=pcbnew.B_SilkS, size_mm=1.0, thickness_mm=0.15):
    t = pcbnew.PCB_TEXT(board)
    t.SetText(text)
    t.SetPosition(pt(x, y))
    t.SetLayer(layer)
    t.SetTextSize(pt(size_mm, size_mm))
    t.SetTextThickness(int(round(thickness_mm * MM)))
    if layer == pcbnew.B_SilkS:
        t.SetMirrored(True)
    board.Add(t)


def add_zone(board, net, layer, poly_pts, clearance_mm=0.2, min_width_mm=0.2, keepout=False, keepout_layers=None):
    z = pcbnew.ZONE(board)
    if keepout:
        z.SetIsRuleArea(True)
        for fn in ("SetDoNotAllowZoneFills", "SetDoNotAllowZones", "SetDoNotAllowCopperPour"):
            if hasattr(z, fn):
                getattr(z, fn)(True)
                break
        z.SetDoNotAllowTracks(True)
        z.SetDoNotAllowVias(True)
        lset = pcbnew.LSET()
        for lyr in keepout_layers:
            lset.AddLayer(lyr)
        z.SetLayerSet(lset)
    else:
        z.SetNet(net)
        z.SetLayer(layer)
        z.SetLocalClearance(int(round(clearance_mm * MM)))
        z.SetMinThickness(int(round(min_width_mm * MM)))
        z.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL)
        z.SetThermalReliefGap(int(round(0.20 * MM)))
        z.SetThermalReliefSpokeWidth(int(round(0.25 * MM)))
    outline = z.Outline()
    outline.NewOutline()
    for px, py in poly_pts:
        outline.Append(int(round(px * MM)), int(round(py * MM)))
    board.Add(z)
    return z


def main():
    comps, nets = parse_netlist(NET_FILE)
    print(f"Parsed {len(comps)} components, {len(nets)} nets")

    board = pcbnew.NewBoard(str(PCB_FILE))
    board.SetCopperLayerCount(4)
    ds = board.GetDesignSettings()
    ds.m_TrackMinWidth = int(0.127 * MM)
    ds.m_ViasMinSize = int(0.45 * MM)
    ds.m_ViasMinDrill = int(0.2 * MM)
    ds.m_CopperEdgeClearance = int(0.3 * MM)
    ds.m_HoleToHoleMin = int(0.25 * MM)
    ds.m_HoleClearance = int(0.25 * MM)
    ds.m_MinClearance = int(0.15 * MM)

    net_objs = {}
    for name in nets:
        ni = pcbnew.NETINFO_ITEM(board, name)
        board.Add(ni)
        net_objs[name] = board.FindNet(name)

    add_edge_circle(board, CX, CY, R_BOARD)

    # Zero-overlap placement across 50.0mm circular PCB (center 100, 100, R=25)
    placements = {
        # TOP (F.Cu) sensors — room-facing
        "U4":  (84.5,  93.5,   0, "F"),   # PIR EKMC1601111 (Ø11mm base / Ø9.5mm lens, THT)
        "U5":  (101.0, 92.5,   0, "F"),   # HLK-LD2410C (22x16mm, THT pins at y=99.0, x=95.92..106.08)
        "U6":  (98.5,  78.2,   0, "F"),   # VEML6030 Top-View 2x2mm OPLGA-6 (exact match to Ø4.5mm Lux aperture!)
        "C14": (82.5, 101.0,   0, "F"),   # 100nF PIR decoupling
        "R18": (79.5, 101.0,   0, "F"),   # 100R PIR RC filter (isolates U4 from 205mA SCD41 pulses!)
        "C28": (85.8, 101.0,   0, "F"),   # 22uF PIR RC filter bulk cap (fc = 72 Hz)
        "C15": (115.5, 99.0,  90, "F"),   # 10uF Radar decoupling
        "C16": (118.0, 99.0,  90, "F"),   # 100nF Radar decoupling
        "C17": (98.5,  81.2,   0, "F"),   # 100nF VEML6030 decoupling
        # Optional Air Quality sensors on Top (room-facing, far from PIR U4, open lower area)
        "U7":  (111.0, 108.5,  0, "F"),   # Sensirion SCD41 CO2 (10.1x10.1mm, I2C 0x62)
        "C26": (111.0, 115.6,  0, "F"),   # 10uF SCD41 local IR-pulse bulk cap (below U7, clear of U1 thermal vias!)
        "C18": (104.2, 109.5, 90, "F"),   # 100nF SCD41 HF decoupling
        "U8":  (92.0,  109.0,  0, "F"),   # Sensirion SGP41 VOC/NOx (2.44x2.44mm, I2C 0x59)
        "C27": (95.6,  109.0, 90, "F"),   # 1uF SGP41 VDDH hotplate decoupling
        "R17": (88.4,  109.0, 90, "F"),   # 10R SGP41 VDD RC filter resistor
        "C19": (92.0,  112.5,  0, "F"),   # 100nF SGP41 VDD RC filter cap

        # BOTTOM (B.Cu) Phoenix Contact MCV 1,5/4-G-3,5 (1843622) vertical 3.5mm header for TFMC 1,5/4-ST-3,5 twin plug
        # Back wall (+3.0mm) faces +Y edge; TFMC twin push-in body extends inward (-Y) -> 0.000mm3 clash in 0° & 20°!
        "J1":  (96.50, 117.2,  0, "B"),   # Pins at x=96.5, 100.0, 103.5, 107.0; body x=94.0..109.4, y=113.0..120.2

        # BOTTOM (B.Cu) ESP32-C6-MINI-1: rot=90 -> antenna points RIGHT (+X), Rmax=24.94mm < 25.00mm (0.00mm overhang!)
        "U3":  (112.75, 99.2, 90, "B"),
        "C12": (115.6, 106.7,  0, "B"),   # 100nF right below U3.3 (+3V3 at 115.15, 105.10)!
        "C11": (109.4,  90.6,  0, "B"),   # 10uF +3V3 bulk directly above U3
        "R16": (109.4,  88.0,  0, "B"),   # 10k GPIO8 strapping pull-up above U3
        "R4":  (113.2,  90.6,  0, "B"),   # 10k EN pull-up above U3
        "C13": (113.2,  88.0,  0, "B"),   # 1uF EN RC delay cap right next to R4 (clear of H2 & J2!)
        "R5":  (103.8,  92.6, 90, "B"),   # 4.7k I2C_SDA pull-up to +3V3_SENS
        "R6":  (105.8,  92.6, 90, "B"),   # 4.7k I2C_SCL pull-up to +3V3_SENS
        "R7":  (86.2,  84.5,   0, "B"),   # 1k LED resistor
        "D3":  (86.2,  86.8,   0, "B"),   # Status LED

        # BOTTOM (B.Cu) USB-C Power, USBLC6-2SC6 ESD, OR-ing (D4/D5) + BOOT (SW1) + HW WDT (U10)
        "J3":  (99.0,  79.8,   0, "B"),   # TYPE-C-31-M-12: metal shell corners R=24.97mm < 25.0mm & SH clear of U5!
        "U11": (99.0,  87.2,  90, "B"),   # USBLC6-2SC6 inline ESD protection on USB_D-/D+ & VBUS
        "R14": (95.4,  86.4,  90, "B"),   # 5.1k CC1 pull-down
        "R15": (102.6, 86.4,  90, "B"),   # 5.1k CC2 pull-down
        "C24": (90.2,  85.8,   0, "B"),   # 100nF USB_VBUS decoupling (strictly above PIR thermal slot keepout y=87.07!)
        "D4":  (93.6,  90.8,  90, "B"),   # SS34 OR-ing diode: USB_VBUS -> +5V (1.1mm clear of PIR thermal slot!)
        "C25": (90.2,  83.2,   0, "B"),   # 22uF 0805 post-OR-ing +5V bulk reservoir (prevents radar switch-on droop)
        "D5":  (85.2,  99.6,   0, "B"),   # SS34 OR-ing diode: +5V_BUCK -> +5V
        "SW1": (106.4, 81.2,  90, "B"),   # BOOT button rotated 90 deg -> 6.39mm clear of H2 M2.5 screw head!
        "U10": (79.5,  101.5,  0, "B"),   # TPS3823-33DBVR HW watchdog + 2.93V supervisor (1.6s timeout)
        "C23": (79.5,  98.2,   0, "B"),   # 100nF U10 decoupling
        "J2":  (117.5,  89.0,  0, "B"),   # 2.54mm SMD 1x2 WDT_EN jumper vertical (rot=0 -> >1mm clear of edge & C13/R4!)
        "R13": (79.5,  105.0,  0, "B"),   # 1k series on U10 /RESET -> J2 -> RESET

        # BOTTOM (B.Cu) 5V -> 3.3V MCU LDO (always-on) + Switched +3V3_SENS LDO (U9) + Switched +5V_RADAR (Q1/Q2)
        "U2":  (98.5,  93.2,   0, "B"),
        "C8":  (95.0,  95.4,  90, "B"),
        "C9":  (101.6, 91.6,  90, "B"),
        "C10": (101.6, 94.8,  90, "B"),
        # Switched +5V_RADAR high-side switch — shifted right so H3 M2.5 screw head has > 4.3mm clearance!
        "R11": (84.2, 106.8,  90, "B"),
        "Q1":  (87.4, 108.3,   0, "B"),
        "C29": (88.8, 105.8,   0, "B"),   # 100nF Q1 G-S soft-start cap (prevents +5V droop on USB-C!)
        "R9":  (87.4, 111.3,   0, "B"),
        "Q2":  (91.6, 108.3,   0, "B"),
        "R10": (91.6, 111.3,   0, "B"),
        "R12": (104.8, 96.2,   0, "B"),
        # Switched +3V3_SENS LDO (U9 TLV75533PDBV with active discharge)
        "U9":  (88.5, 114.2,   0, "B"),
        "C20": (84.5, 114.2,  90, "B"),
        "R8":  (84.5, 117.2,  90, "B"),
        "C21": (92.2, 113.2,  90, "B"),
        "C22": (92.2, 116.2,  90, "B"),

        # BOTTOM (B.Cu) 24V -> 5V Buck (L1 shifted to (92.2, 103.9) -> completely clear of U5.1 THT pin at (95.92, 99.0)!)
        "L1":  (92.2, 103.9, 180, "B"),   # 22uH 6x6mm inductor completely clear of U5.1 THT hole!
        "C6":  (86.6, 103.2,  90, "B"),   # 22uF 5V_BUCK out
        "C7":  (84.2, 103.2,  90, "B"),   # 22uF 5V_BUCK out
        "U1":  (102.0, 104.5, 180, "B"),  # LMR36510ADDA
        "C5":  (97.5,  103.0,  90, "B"),  # 100nF BOOT tightly across U1.7 & U1.8
        "C4":  (96.6,  106.8,   0, "B"),  # 1uF VCC clear of L1 & U1.5
        "R2":  (99.2,  109.2,   0, "B"),  # 100k FB top
        "R3":  (95.6,  109.2,   0, "B"),  # 23.2k FB bot
        "C3":  (106.2, 102.8,  90, "B"),  # 100nF 50V VIN/PGND tightly across U1.1 & U1.2, clear of U3!
        "R1":  (106.5, 109.2,   0, "B"),  # 100k EN cleanly below VIN drop & above F1!
        "C1":  (111.6, 107.4,   0, "B"),  # 4.7uF 50V VIN (below U3)
        "C2":  (111.6, 109.8,   0, "B"),  # 4.7uF 50V VIN
        "FB1": (116.5, 109.4,  90, "B"),  # Ferrite bead (clear of C12 & H4)
        "D2":  (114.2, 112.8, 180, "B"),  # SMBJ28A TVS (Cathode pin 1 right toward +24V_PROT, Anode pin 2 left to GND!)
        "D1":  (113.8, 116.6,   0, "B"),  # SS310 100V/3A Schottky (Rmax=24.2mm < 25.0mm!)
        "F1":  (106.5, 112.4,   0, "B"),  # 300mA/60V 1812 PTC fuse (2.0mm below U1-FB y=110.4, clear of MCV J1!)

        # 4x M2.5 Mounting Holes on R=22.0mm (3.0mm from edge, clear of all parts)
        "H1":  (CX + 22.0 * math.cos(math.radians(-115)), CY + 22.0 * math.sin(math.radians(-115)), 0, "F"),
        "H2":  (CX + 22.0 * math.cos(math.radians(-52)),  CY + 22.0 * math.sin(math.radians(-52)),  0, "F"),
        "H3":  (CX + 22.0 * math.cos(math.radians(152)),  CY + 22.0 * math.sin(math.radians(152)),  0, "F"),
        "H4":  (CX + 22.0 * math.cos(math.radians(22)),   CY + 22.0 * math.sin(math.radians(22)),   0, "F"),

        # 10x B.Cu Debug Test Points (1.0 mm SMD probe pads, strictly clear of Buck loops, RF keepout, PIR slot & M2.5 heads!)
        "TP1":  ( 88.5, 119.8, 0, "B"),  # GND
        "TP2":  ( 86.5,  82.0, 0, "B"),  # +5V (post-OR-ing)
        "TP3":  (104.5,  86.0, 0, "B"),  # +3V3 (MCU always-on)
        "TP4":  ( 92.2, 119.8, 0, "B"),  # +3V3_SENS (switched LDO U9)
        "TP5":  ( 85.0, 110.5, 0, "B"),  # +5V_RADAR (switched Q1/Q2, 4.4mm clear of H3 M2.5 head)
        "TP6":  (101.0,  96.8, 0, "B"),  # I2C_SDA (GPIO0)
        "TP7":  (106.5,  88.0, 0, "B"),  # I2C_SCL (GPIO1, right above R6)
        "TP8":  ( 81.5,  90.5, 0, "B"),  # PIR_OUT (GPIO2)
        "TP9":  ( 97.5,  97.0, 0, "B"),  # UART1_TX (GPIO6 -> Radar RXD)
        "TP10": ( 94.5, 111.8, 0, "B"),  # UART1_RX (GPIO7 <- Radar TXD, clear left of +24V & MCV J1)
    }

    pad_net_map = {}
    for net_name, info in nets.items():
        for ref, pin in info["nodes"]:
            pad_net_map[(ref, pin)] = net_name

    fp_objs = {}
    for ref, cinfo in comps.items():
        if ref not in placements:
            continue
        x, y, rot, side = placements[ref]
        fp = load_fp(cinfo["footprint"])
        board.Add(fp)
        fp.SetReference(ref)
        fp.SetValue(cinfo["value"])
        if cinfo["lcsc"]:
            fp.SetField("LCSC", cinfo["lcsc"])
        if cinfo["mpn"]:
            fp.SetField("MPN", cinfo["mpn"])
        fp.SetPosition(pt(x, y))
        if side == "B":
            fp.Flip(pt(x, y), False)
        fp.SetOrientationDegrees(rot)
        # Keep silkscreen clean and DRC-compliant (>= 0.8mm height, hide refs on crowded passives if needed)
        fp.Reference().SetTextSize(pt(0.8, 0.8))
        fp.Reference().SetTextThickness(int(0.15 * MM))
        fp.Reference().SetVisible(ref in ("U1", "U2", "U3", "U4", "U5", "U6", "U7", "U8", "U9", "U10", "U11", "Q1", "Q2", "J1", "J2", "J3", "SW1", "F1", "D1", "D2", "D4", "D5", "L1") or ref.startswith("TP"))
        ref_pos_override = {
            "J1":  (92.0, 117.2),
            "F1":  (106.5, 109.0),
            "D1":  (113.8, 119.2),
            "D2":  (118.4, 112.8),
            "J2":  (121.0, 88.8),
            "U3":  (112.8, 91.9),
            "Q1":  (87.4, 106.2),
            "Q2":  (91.6, 106.2),
            "U10": (76.8, 101.5),
        }
        if ref in ref_pos_override:
            fp.Reference().SetPosition(pt(*ref_pos_override[ref]))
        fp.Value().SetVisible(False)
        for pad in fp.Pads():
            nname = pad_net_map.get((ref, pad.GetName()))
            if nname and nname in net_objs:
                pad.SetNet(net_objs[nname])
        fp_objs[ref] = fp

    # Trim U3's oversized 43mm-wide datasheet lateral keepout to the exact antenna section (flush to board edge)
    # so it enforces zero copper under the antenna without blocking components 15mm away on a 50mm circular PCB
    u3 = fp_objs["U3"]
    for z in list(u3.Zones()):
        u3.Remove(z)
    # Add exact 4-layer RF Keepout covering ESP32-C6-MINI-1 antenna section (U3@(112.75, 99.2): x >= 118.55 to board edge, y=92.2..106.2)
    add_zone(
        board, None, pcbnew.F_Cu,
        [(118.55, 92.2), (125.5, 92.2), (125.5, 106.2), (118.55, 106.2)],
        keepout=True,
        keepout_layers=[pcbnew.F_Cu, pcbnew.In1_Cu, pcbnew.In2_Cu, pcbnew.B_Cu],
    )

    def pad_all(ref, pin):
        return [(p.GetPosition().x / MM, p.GetPosition().y / MM)
                for p in fp_objs[ref].Pads() if p.GetName() == str(pin)]

    # 1. Thermal isolation routing slot around PIR (U4 at 84.5, 93.5) + 0.40mm 4-layer copper keepout margin
    add_thermal_slot_arc(board, 84.5, 93.5, r_mid=6.6, half_w=0.5, a_start_deg=-55, a_end_deg=40)
    slot_ko_outer = [(84.5 + 7.70 * math.cos(math.radians(a)), 93.5 + 7.70 * math.sin(math.radians(a))) for a in range(-63, 49, 3)]
    slot_ko_inner = [(84.5 + 5.50 * math.cos(math.radians(a)), 93.5 + 5.50 * math.sin(math.radians(a))) for a in range(48, -64, -3)]
    add_zone(
        board, None, pcbnew.F_Cu, slot_ko_outer + slot_ko_inner,
        keepout=True,
        keepout_layers=[pcbnew.F_Cu, pcbnew.In1_Cu, pcbnew.In2_Cu, pcbnew.B_Cu],
    )

    # 2. Local +24V tap (0.8mm) from J1.1 (+24V) -> UP -> RIGHT -> F1.1 (clears J1.2..J1.4!)
    j1_p1 = pad_all("J1", "1")[0]
    f1_p1 = pad_all("F1", "1")[0]
    add_poly_track(board, net_objs["+24V"], pcbnew.B_Cu, [
        j1_p1, (j1_p1[0], f1_p1[1]), f1_p1
    ], 0.8, locked=True)

    # 2b. Pre-routed & LOCKED EMC-critical DC-DC Buck loops purely on B.Cu (0 vias in hot loops!)
    u1_sw = pad_all("U1", "8")[0]
    u1_boot = pad_all("U1", "7")[0]
    u1_fb = pad_all("U1", "5")[0]
    u1_vin = pad_all("U1", "2")[0]
    l1_p1 = pad_all("L1", "1")[0]
    c5_p1, c5_p2 = pad_all("C5", "1")[0], pad_all("C5", "2")[0]
    c3_p1 = pad_all("C3", "1")[0]
    c1_p1, c2_p1 = pad_all("C1", "1")[0], pad_all("C2", "1")[0]
    r2_p2, r3_p1 = pad_all("R2", "2")[0], pad_all("R3", "1")[0]
    # Hot SW node: 1.0mm wide B.Cu bridge U1.8 -> L1.1 (0 vias!) + short tap to C5.2
    add_poly_track(board, net_objs["Net-(U1-SW)"], pcbnew.B_Cu, [u1_sw, (l1_p1[0], u1_sw[1]), l1_p1], 1.0, locked=True)
    add_poly_track(board, net_objs["Net-(U1-SW)"], pcbnew.B_Cu, [u1_sw, (c5_p2[0], u1_sw[1]), c5_p2], 0.35, locked=True)
    # BOOT cap: short B.Cu trace U1.7 -> C5.1 (< 2.5 mm, 0 vias)
    add_poly_track(board, net_objs["Net-(U1-BOOT)"], pcbnew.B_Cu, [u1_boot, (c5_p1[0], u1_boot[1]), c5_p1], 0.35, locked=True)
    # Quiet FB node: short B.Cu trace U1.5 -> R2.2 -> R3.1 (routed below R2/R3 pads, 0 vias, never cuts In1.Cu!)
    y_fb = max(r2_p2[1], r3_p1[1]) + 1.2
    add_poly_track(board, net_objs["Net-(U1-FB)"], pcbnew.B_Cu, [
        u1_fb, (u1_fb[0], y_fb), (r2_p2[0], y_fb), r2_p2
    ], 0.25, locked=True)
    add_poly_track(board, net_objs["Net-(U1-FB)"], pcbnew.B_Cu, [
        (r2_p2[0], y_fb), (r3_p1[0], y_fb), r3_p1
    ], 0.25, locked=True)
    # Tight VIN loop: 0.65mm wide B.Cu trace U1.2 -> C3.1 -> DOWN along x=106.75 (0.67mm clear of U1.3/U1.4, 0.38mm clear of U3 pads!) -> C1.1 -> C2.1 (0 vias!)
    add_poly_track(board, net_objs["Net-(U1-VIN)"], pcbnew.B_Cu, [
        u1_vin, (c3_p1[0], u1_vin[1]), c3_p1, (106.75, c3_p1[1]), (106.75, c1_p1[1]), c1_p1
    ], 0.65, locked=True)
    add_track(board, net_objs["Net-(U1-VIN)"], pcbnew.B_Cu, c1_p1, c2_p1, 0.8, locked=True)

    # 3. Copper planes: In1.Cu = 100% SOLID unbroken GND plane, In2.Cu = +3V3
    plane_poly = [
        (CX + (R_BOARD - 0.4) * math.cos(math.radians(a)), CY + (R_BOARD - 0.4) * math.sin(math.radians(a)))
        for a in range(0, 360, 10)
    ]
    add_zone(board, net_objs["GND"], pcbnew.In1_Cu, plane_poly, clearance_mm=0.25)
    add_zone(board, net_objs["+3V3"], pcbnew.In2_Cu, plane_poly, clearance_mm=0.20)

    # 3b. Perimeter GND via stitching ring (Faraday shield at r=23.2mm, skipping RF keepout, mounting holes & J3 USB-C)
    for deg in (-165, -135, -75, -35, 38, 65, 95, 115, 135, 175):
        vx = CX + 23.2 * math.cos(math.radians(deg))
        vy = CY + 23.2 * math.sin(math.radians(deg))
        if not (vx >= 117.5 and 91.2 <= vy <= 107.2):  # strictly outside RF keepout and clear of H4 (22 deg)!
            add_via(board, net_objs["GND"], vx, vy, 0.6, 0.3, locked=True)
            # Short 0.35mm radial F.Cu + B.Cu anchor tab inward so KiCad DRC never flags via_dangling
            ax_in = CX + 22.8 * math.cos(math.radians(deg))
            ay_in = CY + 22.8 * math.sin(math.radians(deg))
            add_track(board, net_objs["GND"], pcbnew.F_Cu, (vx, vy), (ax_in, ay_in), 0.35, locked=True)
            add_track(board, net_objs["GND"], pcbnew.B_Cu, (vx, vy), (ax_in, ay_in), 0.35, locked=True)

    # 4. Silkscreen markings (placed cleanly clear of all refs & board edge!)
    add_silk_text(board, "+24V", 96.5, 121.3, pcbnew.B_SilkS, 0.8, 0.15)
    add_silk_text(board, "GND", 100.0, 121.3, pcbnew.B_SilkS, 0.8, 0.15)
    add_silk_text(board, "TFMC 1.5", 101.8, 122.7, pcbnew.B_SilkS, 0.8, 0.15)
    add_silk_text(board, "PRESENCE + AQ v2.4", 115.5, 90.0, pcbnew.F_SilkS, 0.8, 0.15)

    # Fill planes & save
    pcbnew.ZONE_FILLER(board).Fill(board.Zones())
    pcbnew.SaveBoard(str(PCB_FILE), board)
    ok = pcbnew.ExportSpecctraDSN(board, str(DSN_FILE))
    print(f"Saved {PCB_FILE.name} and ExportSpecctraDSN={ok}")


if __name__ == "__main__":
    main()
