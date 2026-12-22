#!/usr/bin/env python3
"""Generate clean, orthogonal KiCad 10 schematic for Loxone Presence Sensor with verified LCSC properties."""
import os
import re
import uuid
from pathlib import Path

HW = Path("/home/vyzirac/git/ceiling-presence-sensor/hardware")
SYM_DIR = Path(os.path.expanduser(
    "~/.local/share/flatpak/runtime/org.kicad.KiCad.Library.Symbols/aarch64/stable/active/files/symbols"
))
LOCAL_SYM = HW / "loxone_presence.kicad_sym"
ROOT_UUID = "e5b3f8c0-1111-4444-8888-000000000001"


def uid(seed: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"loxone-presence.{seed}"))


def extract_symbol_block(lib_path: Path, sym_name: str) -> str:
    txt = lib_path.read_text()
    needle = f'(symbol "{sym_name}"'
    idx = txt.find(needle)
    if idx < 0:
        raise KeyError(f"Symbol {sym_name} not found in {lib_path}")
    depth = 0
    for i in range(idx, len(txt)):
        if txt[i] == "(":
            depth += 1
        elif txt[i] == ")":
            depth -= 1
            if depth == 0:
                return txt[idx : i + 1]
    raise RuntimeError(f"Unclosed symbol {sym_name}")


def resolve_symbol_for_embed(lib_name: str, sym_name: str) -> str:
    """Return a KiCad lib_symbols entry with full Lib:Name, resolving any (extends ...) parent."""
    lib_path = LOCAL_SYM if lib_name == "loxone_presence" else SYM_DIR / f"{lib_name}.kicad_sym"
    blk = extract_symbol_block(lib_path, sym_name)
    m_ext = re.search(r'\(extends\s+"([^"]+)"\)', blk)
    if m_ext:
        parent_name = m_ext.group(1)
        parent_blk = extract_symbol_block(lib_path, parent_name)
        # Merge child properties onto parent's geometry/pins
        # Take parent block, rename symbol & sub-symbols to sym_name, replace properties from child
        merged = parent_blk.replace(f'(symbol "{parent_name}"', f'(symbol "{lib_name}:{sym_name}"', 1)
        merged = merged.replace(f'(symbol "{parent_name}_', f'(symbol "{sym_name}_')
        # Replace all properties present in child block
        for cm in re.finditer(r'\(property "([^"]+)" "([^"]*)"', blk):
            prop, val = cm.group(1), cm.group(2)
            if re.search(rf'\(property "{re.escape(prop)}" ', merged):
                merged = re.sub(
                    rf'(\(property "{re.escape(prop)}" )"[^"]*"',
                    lambda m, v=val: m.group(1) + f'"{v}"',
                    merged,
                    count=1,
                )
        return merged
    return blk.replace(f'(symbol "{sym_name}"', f'(symbol "{lib_name}:{sym_name}"', 1)


def parse_pins(sym_block: str) -> dict[str, tuple[float, float, float]]:
    """Return {pin_number: (x, y, angle)} in symbol-local coordinates (Y-up in sym lib)."""
    pins = {}
    for m in re.finditer(
        r'\(pin\s+\w+\s+\w+\s+\(at\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\).*?\(number\s+"([^"]+)"',
        sym_block,
        re.S,
    ):
        x, y, ang, num = float(m.group(1)), float(m.group(2)), float(m.group(3)), m.group(4)
        pins[num] = (x, y, ang)
    return pins


def pin_world(cx: float, cy: float, sym_rot: int, lx: float, ly: float) -> tuple[float, float]:
    """Convert symbol-local pin (Y-up) to schematic world coords (Y-down)."""
    import math
    rad = math.radians(sym_rot)
    # KiCad schematic symbol rotation is CCW in Y-up space, then Y is negated for sheet space
    rx = lx * math.cos(rad) - ly * math.sin(rad)
    ry = lx * math.sin(rad) + ly * math.cos(rad)
    return (round(cx + rx, 4), round(cy - ry, 4))


# Required symbols
SYMBOLS_SPEC = [
    ("Connector_Generic", "Conn_01x02"),
    ("Connector_Generic", "Conn_01x04"),
    ("Connector", "USB_C_Receptacle_USB2.0_16P"),
    ("Connector", "TestPoint"),
    ("Device", "Polyfuse"),
    ("Diode", "SS34"),
    ("Device", "D_TVS"),
    ("Device", "FerriteBead"),
    ("Device", "C"),
    ("Device", "R"),
    ("Device", "L"),
    ("Device", "LED"),
    ("Switch", "SW_Push"),
    ("Regulator_Switching", "LMR36510ADDA"),
    ("Regulator_Linear", "TLV75533PDBV"),
    ("Power_Supervisor", "TPS3823-xxDBV"),
    ("Transistor_FET", "AO3401A"),
    ("Transistor_FET", "Q_NMOS_GSD"),
    ("RF_Module", "ESP32-C6-MINI-1"),
    ("loxone_presence", "EKMC1603111"),
    ("loxone_presence", "HLK-LD2410C"),
    ("loxone_presence", "VEML6030"),
    ("Power_Protection", "USBLC6-2SC6"),
    ("Sensor_Gas", "SCD41-D-R2"),
    ("loxone_presence", "SGP41-D-R4"),
    ("Mechanical", "MountingHole"),
    ("power", "+24V"),
    ("power", "+5V"),
    ("power", "+3V3"),
    ("power", "GND"),
    ("power", "PWR_FLAG"),
]

lib_blocks = {}
sym_pins = {}
for lib, name in SYMBOLS_SPEC:
    key = f"{lib}:{name}"
    blk = resolve_symbol_for_embed(lib, name)
    lib_blocks[key] = blk
    sym_pins[key] = parse_pins(blk)


class SchBuilder:
    def __init__(self):
        self.items = []
        self.pwr_idx = 0
        self.inst_pins = {}  # ref -> {pin_num: (wx, wy)}

    def add_comp(
        self,
        lib_id: str,
        ref: str,
        value: str,
        x: float,
        y: float,
        rot: int = 0,
        footprint: str = "",
        lcsc: str = "",
        mpn: str = "",
        in_bom: str = "yes",
        on_board: str = "yes",
    ):
        u = uid(f"sym.{ref}")
        pins_local = sym_pins[lib_id]
        pin_map = {}
        pin_lines = []
        for pnum, (lx, ly, _ang) in pins_local.items():
            pin_map[pnum] = pin_world(x, y, rot, lx, ly)
            pin_lines.append(f'    (pin "{pnum}" (uuid "{uid(f"pin.{ref}.{pnum}")}"))')
        self.inst_pins[ref] = pin_map

        # Place Reference and Value cleanly away from pins/wires based on part type & rotation
        is_small_2pin = lib_id in ("Device:R", "Device:C", "Device:L", "Device:Polyfuse", "Device:FerriteBead", "Device:D_TVS", "Diode:SS34", "Device:LED")
        if is_small_2pin and rot in (0, 180):
            # Vertical 2-pin part (pins top/bottom) -> put Ref & Value to the right
            ref_pos = (x + 2.54, y - 1.27)
            val_pos = (x + 2.54, y + 1.27)
            just = " (justify left)"
        elif is_small_2pin and rot in (90, 270):
            # Horizontal 2-pin part (pins left/right) -> put Ref above, Value below
            ref_pos = (x, y - 3.175)
            val_pos = (x, y + 3.175)
            just = ""
        elif lib_id == "RF_Module:ESP32-C6-MINI-1":
            ref_pos = (x, y - 27.94)
            val_pos = (x, y - 25.40)
            just = ""
        elif lib_id in ("loxone_presence:EKMC1603111", "loxone_presence:VEML6030"):
            ref_pos = (x + 6.35, y - 3.81)
            val_pos = (x + 6.35, y + 3.81)
            just = " (justify left)"
        elif lib_id in ("loxone_presence:HLK-LD2410C", "loxone_presence:SGP41-D-R4", "Sensor_Gas:SCD41-D-R2"):
            ref_pos = (x + 7.62, y - 3.81)
            val_pos = (x + 7.62, y + 3.81)
            just = " (justify left)"
        elif lib_id == "Regulator_Switching:LMR36510ADDA":
            ref_pos = (x, y - 11.43)
            val_pos = (x, y + 12.70)
            just = ""
        elif lib_id == "Regulator_Linear:TLV75533PDBV":
            ref_pos = (x, y - 7.62)
            val_pos = (x, y + 10.16)
            just = ""
        elif lib_id.startswith("Connector_Generic:"):
            ref_pos = (x, y - 8.89)
            val_pos = (x, y + 11.43)
            just = ""
        else:
            ref_pos = (x, y - 4.445)
            val_pos = (x, y + 4.445)
            just = ""

        props = [
            f'    (property "Reference" "{ref}" (at {ref_pos[0]:.2f} {ref_pos[1]:.2f} 0) (effects (font (size 1.27 1.27)){just}))',
            f'    (property "Value" "{value}" (at {val_pos[0]:.2f} {val_pos[1]:.2f} 0) (effects (font (size 1.27 1.27)){just}))',
            f'    (property "Footprint" "{footprint}" (at {x:.2f} {y+5.08:.2f} 0) (effects (font (size 1.27 1.27)) hide))',
            f'    (property "Datasheet" "~" (at {x:.2f} {y:.2f} 0) (effects (font (size 1.27 1.27)) hide))',
        ]
        if lcsc:
            props.append(f'    (property "LCSC" "{lcsc}" (at {x:.2f} {y:.2f} 0) (effects (font (size 1.27 1.27)) hide))')
        if mpn:
            props.append(f'    (property "MPN" "{mpn}" (at {x:.2f} {y:.2f} 0) (effects (font (size 1.27 1.27)) hide))')

        s = (
            f'  (symbol (lib_id "{lib_id}") (at {x:.2f} {y:.2f} {rot}) (unit 1)\n'
            f'    (exclude_from_sim no) (in_bom {in_bom}) (on_board {on_board}) (dnp no)\n'
            f'    (uuid "{u}")\n'
            + "\n".join(props) + "\n"
            + "\n".join(pin_lines) + "\n"
            f'    (instances (project "loxone-presence-sensor" (path "/{ROOT_UUID}" (reference "{ref}") (unit 1))))\n'
            f'  )'
        )
        self.items.append(s)
        return pin_map

    def add_pwr(self, name: str, x: float, y: float, rot: int = 0):
        self.pwr_idx += 1
        ref = f"#PWR{self.pwr_idx:03d}" if name != "PWR_FLAG" else f"#FLG{self.pwr_idx:03d}"
        lib_id = f"power:{name}"
        u = uid(f"pwr.{ref}")
        s = (
            f'  (symbol (lib_id "{lib_id}") (at {x:.2f} {y:.2f} {rot}) (unit 1)\n'
            f'    (exclude_from_sim no) (in_bom yes) (on_board yes) (dnp no)\n'
            f'    (uuid "{u}")\n'
            f'    (property "Reference" "{ref}" (at {x:.2f} {y:.2f} 0) (effects (font (size 1.27 1.27)) hide))\n'
            f'    (property "Value" "{name}" (at {x:.2f} {y-2.54 if rot==0 else y+2.54:.2f} 0) (effects (font (size 1.27 1.27))))\n'
            f'    (property "Footprint" "" (at {x:.2f} {y:.2f} 0) (effects (font (size 1.27 1.27)) hide))\n'
            f'    (property "Datasheet" "" (at {x:.2f} {y:.2f} 0) (effects (font (size 1.27 1.27)) hide))\n'
            f'    (pin "1" (uuid "{uid(f"pin.{ref}.1")}")) \n'
            f'    (instances (project "loxone-presence-sensor" (path "/{ROOT_UUID}" (reference "{ref}") (unit 1))))\n'
            f'  )'
        )
        self.items.append(s)

    def wire(self, p1: tuple[float, float], p2: tuple[float, float]):
        if abs(p1[0] - p2[0]) < 1e-4 and abs(p1[1] - p2[1]) < 1e-4:
            return
        u = uid(f"w.{len(self.items)}.{p1}.{p2}")
        self.items.append(
            f'  (wire (pts (xy {p1[0]:.2f} {p1[1]:.2f}) (xy {p2[0]:.2f} {p2[1]:.2f}))'
            f' (stroke (width 0) (type default)) (uuid "{u}"))'
        )

    def wire_ortho(self, p1: tuple[float, float], p2: tuple[float, float], horiz_first: bool = True):
        if abs(p1[0] - p2[0]) < 1e-4 or abs(p1[1] - p2[1]) < 1e-4:
            self.wire(p1, p2)
        elif horiz_first:
            mid = (p2[0], p1[1])
            self.wire(p1, mid)
            self.wire(mid, p2)
        else:
            mid = (p1[0], p2[1])
            self.wire(p1, mid)
            self.wire(mid, p2)

    def junction(self, p: tuple[float, float]):
        u = uid(f"j.{len(self.items)}.{p}")
        self.items.append(f'  (junction (at {p[0]:.2f} {p[1]:.2f}) (diameter 0) (color 0 0 0 0) (uuid "{u}"))')

    def label(self, text: str, p: tuple[float, float], rot: int = 0):
        u = uid(f"lbl.{len(self.items)}.{text}.{p}")
        self.items.append(
            f'  (label "{text}" (at {p[0]:.2f} {p[1]:.2f} {rot}) (fields_autoplaced yes)\n'
            f'    (effects (font (size 1.27 1.27)) (justify left bottom)) (uuid "{u}"))'
        )

    def no_connect(self, p: tuple[float, float]):
        u = uid(f"nc.{len(self.items)}.{p}")
        self.items.append(f'  (no_connect (at {p[0]:.2f} {p[1]:.2f}) (uuid "{u}"))')

    def text(self, s: str, x: float, y: float, size: float = 2.0):
        u = uid(f"txt.{len(self.items)}.{x}.{y}")
        self.items.append(
            f'  (text "{s}" (exclude_from_sim no) (at {x:.2f} {y:.2f} 0)\n'
            f'    (effects (font (size {size:.2f} {size:.2f}) bold) (justify left)) (uuid "{u}"))'
        )


sb = SchBuilder()

# ==============================================================================
# BLOCK 1: PHOENIX MCV 1,5/4-G-3,5 (1843622) FOR TWIN PUSH-IN PLUG TFMC 1,5/4-ST-3,5 (1772634)
# Pass-through bridging (+24V, GND, TREE+, TREE-) happens inside the removable 2x4 TFMC plug!
# ==============================================================================
sb.text("1. 24V BUS HEADER (PHOENIX MCV 1,5/4-G-3,5 + TFMC TWIN PLUG)", 20.32, 20.32)

fp_mcv = "Connector_Phoenix_MC:PhoenixContact_MCV_1,5_4-G-3.5_1x04_P3.50mm_Vertical"
j1 = sb.add_comp("Connector_Generic:Conn_01x04", "J1", "MCV_1.5_4-G-3.5", 48.26, 40.64, rot=0,
                 footprint=fp_mcv, lcsc="C480549", mpn="MCV 1,5/ 4-G-3,5")

# Pin 1 = +24V (OR), Pin 2 = GND (OR-BI), Pin 3 = TREE+ (ZE, NC on PCB), Pin 4 = TREE- (ZE-BI, NC on PCB)
sb.wire(j1["1"], (j1["1"][0] - 10.16, j1["1"][1]))
sb.add_pwr("+24V", j1["1"][0] - 10.16, j1["1"][1])
sb.wire((j1["1"][0] - 5.08, j1["1"][1]), (j1["1"][0] - 5.08, j1["1"][1] - 5.08))
sb.junction((j1["1"][0] - 5.08, j1["1"][1]))
sb.add_pwr("PWR_FLAG", j1["1"][0] - 5.08, j1["1"][1] - 5.08)

sb.wire(j1["2"], (j1["2"][0] - 10.16, j1["2"][1]))
sb.wire((j1["2"][0] - 10.16, j1["2"][1]), (j1["2"][0] - 10.16, j1["2"][1] + 12.70))
sb.add_pwr("GND", j1["2"][0] - 10.16, j1["2"][1] + 12.70)
sb.wire((j1["2"][0] - 15.24, j1["2"][1] + 12.70), (j1["2"][0] - 10.16, j1["2"][1] + 12.70))
sb.junction((j1["2"][0] - 10.16, j1["2"][1] + 12.70))
sb.add_pwr("PWR_FLAG", j1["2"][0] - 15.24, j1["2"][1] + 12.70)

# TREE+ (pin 3) & TREE- (pin 4): bridged inside Loxone 200358 clamp, zero stubs on PCB
sb.no_connect(j1["3"])
sb.no_connect(j1["4"])
sb.text("Pin 1: +24V (OR)  |  Pin 2: GND (OR-BI)", 20.32, 60.96, size=1.1)
sb.text("Pin 3/4: TREE+/TREE- bridged inside TFMC 1,5/4-ST-3,5 twin plug (NC on PCB)", 20.32, 63.50, size=1.1)

# ==============================================================================
# BLOCK 2: INPUT PROTECTION & 24V -> 5V BUCK (LMR36510ADDA, 400kHz)
# ==============================================================================
sb.text("2. INPUT PROTECTION & 24V -> 5V BUCK (LMR36510ADDA)", 96.52, 20.32)

y_rail = 38.10
sb.add_pwr("+24V", 96.52, y_rail)
f1 = sb.add_comp("Device:Polyfuse", "F1", "300mA_60V", 104.14, y_rail, rot=90,
                 footprint="Fuse:Fuse_1812_4532Metric", lcsc="C70109", mpn="mSMD030-60V")
d1 = sb.add_comp("Diode:SS34", "D1", "SS310", 116.84, y_rail, rot=180,
                 footprint="Diode_SMD:D_SMA", lcsc="C85658", mpn="SS310")
fb1 = sb.add_comp("Device:FerriteBead", "FB1", "600R_2A", 132.08, y_rail, rot=90,
                  footprint="Inductor_SMD:L_0805_2012Metric", lcsc="C1017", mpn="PZ2012U601-2R0TF")

# Check pin order for horizontal Polyfuse (rot=90), SS34 (rot=180: A on left, K on right), FB1 (rot=90)
# Connect left-to-right safely by sorting x
def lr_pins(pm):
    pts = sorted(pm.values(), key=lambda t: t[0])
    return pts[0], pts[-1]

f1_l, f1_r = lr_pins(f1)
d1_a, d1_k = d1["2"], d1["1"]  # Diode: pin 2 = A, pin 1 = K (with rot=180, A is left, K is right)
fb1_l, fb1_r = lr_pins(fb1)

sb.wire((96.52, y_rail), f1_l)
sb.wire(f1_r, d1_a)
sb.wire(d1_k, fb1_l)

# TVS SMBJ28A after D1 (node +24V_PROT): rot=270 puts Pin 1 (Cathode K) on TOP (+24V_PROT) and Pin 2 (Anode A) on BOTTOM (GND)!
tvs_x = 124.46
d2 = sb.add_comp("Device:D_TVS", "D2", "SMBJ28A", tvs_x, y_rail + 10.16, rot=270,
                 footprint="Diode_SMD:D_SMB", lcsc="C113997", mpn="SMBJ28A")
assert d2["1"][1] < d2["2"][1], f"D2 SMBJ28A cathode (pin 1) must be on top (+24V_PROT), got {d2}"
sb.junction((tvs_x, y_rail))
sb.wire((tvs_x, y_rail), d2["1"])
sb.add_pwr("GND", d2["2"][0], d2["2"][1])

# Input bulk/decoupling caps after FB1 (+24V_FILT)
c1 = sb.add_comp("Device:C", "C1", "4.7uF_50V", 142.24, y_rail + 10.16, rot=0,
                 footprint="Capacitor_SMD:C_1206_3216Metric", lcsc="C29823", mpn="CL31B475KBHNNNE")
c2 = sb.add_comp("Device:C", "C2", "4.7uF_50V", 149.86, y_rail + 10.16, rot=0,
                 footprint="Capacitor_SMD:C_1206_3216Metric", lcsc="C29823", mpn="CL31B475KBHNNNE")
c3 = sb.add_comp("Device:C", "C3", "100nF_50V", 157.48, y_rail + 10.16, rot=0,
                 footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")

# Buck IC U1 (LMR36510ADDA)
u1 = sb.add_comp(
    "Regulator_Switching:LMR36510ADDA", "U1", "LMR36510ADDA", 177.80, 43.18, rot=0,
    footprint="Package_SO:Texas_HTSOP-8-1EP_3.9x4.9mm_P1.27mm_EP2.95x4.9mm_Mask2.4x3.1mm_ThermalVias",
    lcsc="C1858393", mpn="LMR36510ADDAR",
)
# U1 VIN is at (167.64, 38.10) — exact match with y_rail = 38.10!
sb.wire(fb1_r, u1["2"])
sb.junction((137.16, y_rail))
sb.wire((137.16, y_rail), (137.16, y_rail - 5.08))
sb.add_pwr("PWR_FLAG", 137.16, y_rail - 5.08)
for cap in (c1, c2, c3):
    sb.junction((cap["1"][0], y_rail))
    sb.wire((cap["1"][0], y_rail), cap["1"])
    sb.add_pwr("GND", cap["2"][0], cap["2"][1])

# EN pull-up R1 (100k to VIN)
r1 = sb.add_comp("Device:R", "R1", "100k", 162.56, 43.18, rot=0,
                 footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C25803", mpn="0603WAF1003T5E")
sb.junction((162.56, y_rail))
sb.wire((162.56, y_rail), r1["1"])
sb.wire_ortho(r1["2"], u1["3"], horiz_first=False)

# VCC bypass C4 (1uF)
c4 = sb.add_comp("Device:C", "C4", "1uF", 162.56, 55.88, rot=0,
                 footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C15849", mpn="CL10A105KB8NNNC")
sb.wire_ortho(u1["6"], c4["1"], horiz_first=True)
sb.add_pwr("GND", c4["2"][0], c4["2"][1])

# PGND (1) & PAD (9) to GND
sb.wire(u1["1"], (u1["1"][0], u1["1"][1] + 5.08))
sb.wire(u1["9"], (u1["9"][0], u1["9"][1] + 5.08))
sb.wire((u1["1"][0], u1["1"][1] + 5.08), (u1["9"][0], u1["9"][1] + 5.08))
sb.junction((u1["1"][0], u1["1"][1] + 5.08))
sb.add_pwr("GND", u1["1"][0], u1["1"][1] + 5.08)

# PG (pin 4) no_connect
sb.no_connect(u1["4"])

# BOOT cap C5 (100nF) between BOOT (pin 7) and SW (pin 8)
c5 = sb.add_comp("Device:C", "C5", "100nF_50V", 193.04, 33.02, rot=90,
                 footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
c5_l, c5_r = lr_pins(c5)
sb.wire_ortho(u1["7"], c5_l, horiz_first=False)

# Inductor L1 (22uH, 2.3A) on SW (pin 8) -> +5V
l1 = sb.add_comp("Device:L", "L1", "22uH", 203.20, 40.64, rot=90,
                 footprint="Inductor_SMD:L_6.3x6.3_H3", lcsc="C83454", mpn="SWPA6045S220MT")
l1_l, l1_r = lr_pins(l1)
sb.wire(u1["8"], l1_l)
sb.wire_ortho(c5_r, (195.58, u1["8"][1]), horiz_first=False)
sb.junction((195.58, u1["8"][1]))

# +5V_BUCK out of L1 -> D5 (SS34 OR-ing diode) -> +5V (isolates buck from USB-C 5V!)
v5_y = l1_r[1]
sb.wire(l1_r, (233.68, v5_y))
d5 = sb.add_comp("Diode:SS34", "D5", "SS34", 241.30, v5_y, rot=180,
                 footprint="Diode_SMD:D_SMA", lcsc="C8678", mpn="SS34")
d5_l, d5_r = lr_pins(d5)
sb.wire((233.68, v5_y), d5_l)
sb.wire(d5_r, (254.00, v5_y))
sb.add_pwr("+5V", 254.00, v5_y)
sb.junction((248.92, v5_y))
sb.wire((248.92, v5_y), (248.92, v5_y - 5.08))
sb.add_pwr("PWR_FLAG", 248.92, v5_y - 5.08)
# Post-OR-ing +5V bulk reservoir C25 (22uF 16V 0805) prevents +5V charge-sharing droop when Q1 (+5V_RADAR) switches ON
c25 = sb.add_comp("Device:C", "C25", "22uF_16V", 251.46, v5_y + 10.16, rot=0,
                  footprint="Capacitor_SMD:C_0805_2012Metric", lcsc="C45783", mpn="CL21A226MAQNNNE")
sb.junction((c25["1"][0], v5_y))
sb.wire((c25["1"][0], v5_y), c25["1"])
sb.add_pwr("GND", c25["2"][0], c25["2"][1])

# Output caps C6, C7 (22uF 16V 0805) on +5V_BUCK before D5
c6 = sb.add_comp("Device:C", "C6", "22uF_16V", 215.90, v5_y + 10.16, rot=0,
                 footprint="Capacitor_SMD:C_0805_2012Metric", lcsc="C45783", mpn="CL21A226MAQNNNE")
c7 = sb.add_comp("Device:C", "C7", "22uF_16V", 223.52, v5_y + 10.16, rot=0,
                 footprint="Capacitor_SMD:C_0805_2012Metric", lcsc="C45783", mpn="CL21A226MAQNNNE")
for cap in (c6, c7):
    sb.junction((cap["1"][0], v5_y))
    sb.wire((cap["1"][0], v5_y), cap["1"])
    sb.add_pwr("GND", cap["2"][0], cap["2"][1])

# Feedback divider R2 (100k) & R3 (23.2k) -> 5.31V before D5 -> ~5.0V on +5V rail!
r2 = sb.add_comp("Device:R", "R2", "100k", 231.14, v5_y + 7.62, rot=0,
                 footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C25803", mpn="0603WAF1003T5E")
r3 = sb.add_comp("Device:R", "R3", "23.2k", 231.14, v5_y + 20.32, rot=0,
                 footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C23346", mpn="0603WAF2322T5E")
sb.junction((231.14, v5_y))
sb.wire((231.14, v5_y), r2["1"])
sb.wire(r2["2"], r3["1"])
sb.add_pwr("GND", r3["2"][0], r3["2"][1])
fb_mid = (231.14, (r2["2"][1] + r3["1"][1]) / 2)
sb.junction(fb_mid)
sb.wire(fb_mid, (193.04, fb_mid[1]))
sb.wire_ortho((193.04, fb_mid[1]), u1["5"], horiz_first=False)

# ==============================================================================
# BLOCK 3: 5V -> 3.3V MCU LDO + SWITCHED SENSOR RAILS (+3V3_SENS & +5V_RADAR)
# ==============================================================================
sb.text("3. 3.3V MCU LDO + SWITCHED SENSOR RAILS", 254.00, 20.32)

# 3a. Always-on +3V3 (MCU, Reset, Debug)
u2 = sb.add_comp("Regulator_Linear:TLV75533PDBV", "U2", "TLV75533PDBV", 266.70, 40.64, rot=0,
                 footprint="Package_TO_SOT_SMD:SOT-23-5", lcsc="C404027", mpn="TLV75533PDBVR")
sb.add_pwr("+5V", 251.46, u2["1"][1])
sb.wire((251.46, u2["1"][1]), u2["1"])
sb.junction((256.54, u2["1"][1]))
sb.wire_ortho((256.54, u2["1"][1]), u2["3"], horiz_first=False)  # EN tied to IN
c8 = sb.add_comp("Device:C", "C8", "1uF", 254.00, 48.26, rot=0,
                 footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C15849", mpn="CL10A105KB8NNNC")
sb.junction((254.00, u2["1"][1]))
sb.wire((254.00, u2["1"][1]), c8["1"])
sb.add_pwr("GND", c8["2"][0], c8["2"][1])
sb.add_pwr("GND", u2["2"][0], u2["2"][1])
sb.no_connect(u2["4"])

sb.wire(u2["5"], (292.10, u2["5"][1]))
sb.add_pwr("+3V3", 292.10, u2["5"][1])
c9 = sb.add_comp("Device:C", "C9", "10uF", 281.94, 48.26, rot=0,
                 footprint="Capacitor_SMD:C_0805_2012Metric", lcsc="C15850", mpn="CL21A106KAYNNNE")
c10 = sb.add_comp("Device:C", "C10", "100nF", 289.56, 48.26, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
for cap in (c9, c10):
    sb.junction((cap["1"][0], u2["5"][1]))
    sb.wire((cap["1"][0], u2["5"][1]), cap["1"])
    sb.add_pwr("GND", cap["2"][0], cap["2"][1])

# 3b. Switched +3V3_SENS LDO (U9 TLV75533PDBV, active output discharge, EN = GPIO20 SENS_3V3_EN)
u9 = sb.add_comp("Regulator_Linear:TLV75533PDBV", "U9", "TLV75533PDBV", 322.58, 40.64, rot=0,
                 footprint="Package_TO_SOT_SMD:SOT-23-5", lcsc="C404027", mpn="TLV75533PDBVR")
sb.add_pwr("+5V", 307.34, u9["1"][1])
sb.wire((307.34, u9["1"][1]), u9["1"])
c20 = sb.add_comp("Device:C", "C20", "1uF", 309.88, 48.26, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C15849", mpn="CL10A105KB8NNNC")
sb.junction((309.88, u9["1"][1]))
sb.wire((309.88, u9["1"][1]), c20["1"])
sb.add_pwr("GND", c20["2"][0], c20["2"][1])
# EN controlled by SENS_3V3_EN with 100k pull-down R8
sb.wire(u9["3"], (302.26, u9["3"][1]))
sb.label("SENS_3V3_EN", (302.26, u9["3"][1]))
r8 = sb.add_comp("Device:R", "R8", "100k", 304.80, 48.26, rot=0,
                 footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C25803", mpn="0603WAF1003T5E")
sb.junction((304.80, u9["3"][1]))
sb.wire((304.80, u9["3"][1]), r8["1"])
sb.add_pwr("GND", r8["2"][0], r8["2"][1])
sb.add_pwr("GND", u9["2"][0], u9["2"][1])
sb.no_connect(u9["4"])
sb.wire(u9["5"], (347.98, u9["5"][1]))
sb.label("+3V3_SENS", (347.98, u9["5"][1]))
c21 = sb.add_comp("Device:C", "C21", "10uF", 337.82, 48.26, rot=0,
                  footprint="Capacitor_SMD:C_0805_2012Metric", lcsc="C15850", mpn="CL21A106KAYNNNE")
c22 = sb.add_comp("Device:C", "C22", "100nF", 345.44, 48.26, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
for cap in (c21, c22):
    sb.junction((cap["1"][0], u9["5"][1]))
    sb.wire((cap["1"][0], u9["5"][1]), cap["1"])
    sb.add_pwr("GND", cap["2"][0], cap["2"][1])

# 3c. Switched +5V_RADAR High-Side P-MOSFET (Q1 AO3401A + Q2 2N7002, EN = GPIO21 RADAR_5V_EN)
q1 = sb.add_comp("Transistor_FET:AO3401A", "Q1", "AO3401A", 373.38, 38.10, rot=270,
                 footprint="Package_TO_SOT_SMD:SOT-23", lcsc="C15127", mpn="AO3401A")
# With rot=270 on AO3401A: S(2) is LEFT, D(3) is RIGHT, G(1) is BOTTOM!
sb.wire(q1["2"], (q1["2"][0] - 5.08, q1["2"][1]))
sb.add_pwr("+5V", q1["2"][0] - 5.08, q1["2"][1])
# Gate pull-up R9 (100k to +5V) + soft-start cap C29 (100nF across G-S to prevent +5V droop on USB-C)
r9 = sb.add_comp("Device:R", "R9", "100k", q1["1"][0] - 5.08, q1["1"][1] + 5.08, rot=0,
                 footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C25803", mpn="0603WAF1003T5E")
sb.add_pwr("+5V", r9["1"][0], r9["1"][1])
sb.wire_ortho(q1["1"], r9["2"], horiz_first=False)
c29 = sb.add_comp("Device:C", "C29", "100nF", q1["1"][0] - 12.70, q1["1"][1] + 5.08, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
sb.add_pwr("+5V", c29["1"][0], c29["1"][1])
sb.wire_ortho(r9["2"], c29["2"], horiz_first=True)
sb.junction(r9["2"])
# N-MOSFET Q2 (2N7002) pulls Q1 gate LOW when RADAR_5V_EN is HIGH
q2 = sb.add_comp("Transistor_FET:Q_NMOS_GSD", "Q2", "2N7002", q1["1"][0] - 2.54, 58.42, rot=0,
                 footprint="Package_TO_SOT_SMD:SOT-23", lcsc="C8545", mpn="2N7002")
sb.wire_ortho(q1["1"], q2["3"], horiz_first=False)
sb.junction(q1["1"])
sb.add_pwr("GND", q2["2"][0], q2["2"][1])
sb.wire(q2["1"], (q2["1"][0] - 10.16, q2["1"][1]))
sb.label("RADAR_5V_EN", (q2["1"][0] - 10.16, q2["1"][1]))
r10 = sb.add_comp("Device:R", "R10", "100k", q2["1"][0] - 5.08, q2["1"][1] + 7.62, rot=0,
                  footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C25803", mpn="0603WAF1003T5E")
sb.junction((q2["1"][0] - 5.08, q2["1"][1]))
sb.wire((q2["1"][0] - 5.08, q2["1"][1]), r10["1"])
sb.add_pwr("GND", r10["2"][0], r10["2"][1])
# Switched +5V_RADAR output with 10k discharge resistor R11 + PWR_FLAG
sb.wire(q1["3"], (q1["3"][0] + 15.24, q1["3"][1]))
sb.label("+5V_RADAR", (q1["3"][0] + 15.24, q1["3"][1]))
sb.wire((q1["3"][0] + 5.08, q1["3"][1]), (q1["3"][0] + 5.08, q1["3"][1] - 5.08))
sb.junction((q1["3"][0] + 5.08, q1["3"][1]))
sb.add_pwr("PWR_FLAG", q1["3"][0] + 5.08, q1["3"][1] - 5.08)
r11 = sb.add_comp("Device:R", "R11", "10k", q1["3"][0] + 10.16, q1["3"][1] + 10.16, rot=0,
                  footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C25804", mpn="0603WAF1002T5E")
sb.junction((q1["3"][0] + 10.16, q1["3"][1]))
sb.wire((q1["3"][0] + 10.16, q1["3"][1]), r11["1"])
sb.add_pwr("GND", r11["2"][0], r11["2"][1])

# ==============================================================================
# BLOCK 4: MCU ESP32-C6-MINI-1 + RESET + I2C PULL-UPS + DEBUG + STATUS LED
# ==============================================================================
sb.text("4. MCU ESP32-C6-MINI-1 (RISC-V, WI-FI 6, USB-JTAG)", 114.30, 81.28)

u3 = sb.add_comp("RF_Module:ESP32-C6-MINI-1", "U3", "ESP32-C6-MINI-1", 152.40, 127.00, rot=0,
                 footprint="RF_Module:ESP32-C6-MINI-1", lcsc="C5736265", mpn="ESP32-C6-MINI-1-N4")

# Power + Decoupling (spread cleanly above U3, well clear of RXD0/TXD0)
sb.wire(u3["3"], (u3["3"][0], u3["3"][1] - 7.62))
sb.add_pwr("+3V3", u3["3"][0], u3["3"][1] - 7.62)
c11 = sb.add_comp("Device:C", "C11", "10uF", 167.64, 99.06, rot=0,
                  footprint="Capacitor_SMD:C_0805_2012Metric", lcsc="C15850", mpn="CL21A106KAYNNNE")
c12 = sb.add_comp("Device:C", "C12", "100nF", 180.34, 99.06, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
sb.wire((u3["3"][0], u3["3"][1] - 7.62), (180.34, u3["3"][1] - 7.62))
sb.junction((u3["3"][0], u3["3"][1] - 7.62))
for cap in (c11, c12):
    sb.wire((cap["1"][0], u3["3"][1] - 7.62), cap["1"])
    sb.junction((cap["1"][0], u3["3"][1] - 7.62))
    sb.add_pwr("GND", cap["2"][0], cap["2"][1])

# GND (all stacked GND pins at u3["1"])
sb.add_pwr("GND", u3["1"][0], u3["1"][1])

# EN (pin 8) RC Reset circuit: 10k pull-up + 1uF cap + RESET label (shifted left, clear of I2C)
sb.wire(u3["8"], (119.38, u3["8"][1]))
sb.label("RESET", (119.38, u3["8"][1]))
r4 = sb.add_comp("Device:R", "R4", "10k", 124.46, u3["8"][1] - 7.62, rot=0,
                 footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C25804", mpn="0603WAF1002T5E")
c13 = sb.add_comp("Device:C", "C13", "1uF", 124.46, u3["8"][1] + 7.62, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C15849", mpn="CL10A105KB8NNNC")
sb.add_pwr("+3V3", r4["1"][0], r4["1"][1])
sb.wire(r4["2"], (124.46, u3["8"][1]))
sb.junction((124.46, u3["8"][1]))
sb.wire((124.46, u3["8"][1]), c13["1"])
sb.add_pwr("GND", c13["2"][0], c13["2"][1])

# Left-side signals on U3
def stub_label(pin_pt, dx, text):
    end = (pin_pt[0] + dx, pin_pt[1])
    sb.wire(pin_pt, end)
    sb.label(text, end)

stub_label(u3["12"], -15.24, "I2C_SDA")     # GPIO0
stub_label(u3["13"], -15.24, "I2C_SCL")     # GPIO1
stub_label(u3["5"],  -15.24, "PIR_OUT")     # GPIO2
stub_label(u3["6"],  -15.24, "RADAR_OUT")   # GPIO3
stub_label(u3["15"], -15.24, "UART1_TX")    # GPIO6
stub_label(u3["16"], -15.24, "UART1_RX")    # GPIO7
stub_label(u3["23"], -15.24, "BOOT")        # GPIO9

# Right-side signals on U3
stub_label(u3["17"], 15.24, "USB_D-")       # GPIO12
stub_label(u3["18"], 15.24, "USB_D+")       # GPIO13
stub_label(u3["25"], 15.24, "WDT_WDI")      # GPIO19 -> U10 TPS3823-33DBVR WDI (toggle < 1.6 s)
stub_label(u3["26"], 15.24, "SENS_3V3_EN")  # GPIO20 -> U9 EN (+3V3_SENS)
stub_label(u3["27"], 15.24, "RADAR_5V_EN")  # GPIO21 -> Q2 gate (+5V_RADAR)

# GPIO8 (pin 22) 10k pull-up to +3V3: required by ESP32-C6 Hardware Design Guidelines so GPIO9=LOW (SW1) reliably enters Download Boot
r16 = sb.add_comp("Device:R", "R16", "10k", 198.12, u3["22"][1] - 6.35, rot=0,
                  footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C25804", mpn="0603WAF1002T5E")
sb.add_pwr("+3V3", r16["1"][0], r16["1"][1])
sb.wire_ortho(u3["22"], r16["2"], horiz_first=True)

# Status LED on IO18 (pin 24)
r7 = sb.add_comp("Device:R", "R7", "1k", 180.34, u3["24"][1], rot=90,
                 footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C21190", mpn="0603WAF1001T5E")
r7_l, r7_r = lr_pins(r7)
sb.wire(u3["24"], r7_l)
d3 = sb.add_comp("Device:LED", "D3", "GREEN", 190.50, u3["24"][1] + 5.08, rot=90,
                 footprint="LED_SMD:LED_0603_1608Metric", lcsc="C12624", mpn="KT-0603G")
# LED rot=90 -> pin 2 (A) at top, pin 1 (K) at bottom (verify via sorted y)
d3_top, d3_bot = sorted(d3.values(), key=lambda t: t[1])
sb.wire_ortho(r7_r, d3_top, horiz_first=True)
sb.add_pwr("GND", d3_bot[0], d3_bot[1])

# Explicit no_connect on all unused GPIOs & NC pins of ESP32-C6-MINI-1
for unused in ["4", "7", "9", "10", "19", "20", "21", "28", "29", "30", "31", "32", "33", "34", "35"]:
    sb.no_connect(u3[unused])

# I2C Pull-ups (4.7k to SWITCHED +3V3_SENS -> ZERO parasitic back-powering when sensors off!)
r5 = sb.add_comp("Device:R", "R5", "4.7k", 104.14, 106.68, rot=0,
                 footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C23162", mpn="0603WAF4701T5E")
r6 = sb.add_comp("Device:R", "R6", "4.7k", 111.76, 106.68, rot=0,
                 footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C23162", mpn="0603WAF4701T5E")
sb.wire(r5["1"], (r5["1"][0], r5["1"][1] - 2.54))
sb.wire((r5["1"][0], r5["1"][1] - 2.54), (r6["1"][0], r6["1"][1] - 2.54))
sb.wire((r6["1"][0], r6["1"][1] - 2.54), r6["1"])
sb.label("+3V3_SENS", (r5["1"][0], r5["1"][1] - 2.54))
sb.wire(r5["2"], (r5["2"][0], r5["2"][1] + 2.54))
sb.label("I2C_SDA", (r5["2"][0], r5["2"][1] + 2.54))
sb.wire(r6["2"], (r6["2"][0], r6["2"][1] + 2.54))
sb.label("I2C_SCL", (r6["2"][0], r6["2"][1] + 2.54))

# USB-C Power + Native USB-Serial/JTAG Debug (J3 + U11 USBLC6-2SC6 ESD + D4 SS34 OR-ing + R14/R15 5.1k CC) + BOOT button (SW1)
sb.text("5. USB-C BENCH POWER, ESD TVS & NATIVE USB-JTAG DEBUG", 223.52, 81.28)
j3 = sb.add_comp("Connector:USB_C_Receptacle_USB2.0_16P", "J3", "USB_C_DEBUG", 236.22, 109.22, rot=0,
                 footprint="Connector_USB:USB_C_Receptacle_HRO_TYPE-C-31-M-12",
                 lcsc="C165948", mpn="TYPE-C-31-M-12")
# VBUS (A4/A9/B4/B9 stacked) -> C24 (100nF) + U11.5 (ESD VBUS clamp) -> D4 (SS34) -> +5V rail
c24 = sb.add_comp("Device:C", "C24", "100nF", 254.00, j3["A4"][1] - 7.62, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
d4 = sb.add_comp("Diode:SS34", "D4", "SS34", 279.40, j3["A4"][1], rot=180,
                 footprint="Diode_SMD:D_SMA", lcsc="C8678", mpn="SS34")
d4_l, d4_r = lr_pins(d4)
sb.wire(j3["A4"], d4_l)
sb.junction((254.00, j3["A4"][1]))
sb.wire((254.00, j3["A4"][1]), c24["2"])
sb.add_pwr("GND", c24["1"][0], c24["1"][1])
sb.wire(d4_r, (292.10, j3["A4"][1]))
sb.add_pwr("+5V", 292.10, j3["A4"][1])
# CC1 (A5) & CC2 (B5) -> 5.1k pull-downs (R14, R15) for USB-C PD 5V negotiation
r14 = sb.add_comp("Device:R", "R14", "5.1k", 251.46, j3["A5"][1] + 15.24, rot=0,
                  footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C23186", mpn="0603WAF5101T5E")
sb.wire_ortho(j3["A5"], r14["1"], horiz_first=True)
sb.add_pwr("GND", r14["2"][0], r14["2"][1])
r15 = sb.add_comp("Device:R", "R15", "5.1k", 259.08, j3["B5"][1] + 15.24, rot=0,
                  footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C23186", mpn="0603WAF5101T5E")
sb.wire_ortho(j3["B5"], r15["1"], horiz_first=True)
sb.add_pwr("GND", r15["2"][0], r15["2"][1])
# USBLC6-2SC6 low-capacitance USB 2.0 ESD array inline on USB_D- / USB_D+ + VBUS rail clamp
u11 = sb.add_comp("Power_Protection:USBLC6-2SC6", "U11", "USBLC6-2SC6", 269.24, j3["B7"][1], rot=0,
                  footprint="Package_TO_SOT_SMD:SOT-23-6", lcsc="C7519", mpn="USBLC6-2SC6")
sb.junction((u11["5"][0], j3["A4"][1]))
sb.wire((u11["5"][0], j3["A4"][1]), u11["5"])
sb.add_pwr("GND", u11["2"][0], u11["2"][1])
# USB_D- (A7 & B7 tied) -> U11.1 -> U11.6 -> ESP32-C6 GPIO12
sb.wire(j3["A7"], (256.54, j3["A7"][1]))
sb.wire(j3["B7"], (256.54, j3["B7"][1]))
sb.wire((256.54, j3["A7"][1]), (256.54, j3["B7"][1]))
sb.junction((256.54, j3["B7"][1]))
sb.wire((256.54, j3["B7"][1]), u11["1"])
sb.wire(u11["6"], (u11["6"][0] + 7.62, u11["6"][1]))
sb.label("USB_D-", (u11["6"][0] + 7.62, u11["6"][1]))
# USB_D+ (A6 & B6 tied) -> U11.3 -> U11.4 -> ESP32-C6 GPIO13
sb.wire(j3["A6"], (254.00, j3["A6"][1]))
sb.wire(j3["B6"], (254.00, j3["B6"][1]))
sb.wire((254.00, j3["A6"][1]), (254.00, j3["B6"][1]))
sb.junction((254.00, j3["A6"][1]))
sb.wire_ortho((254.00, j3["A6"][1]), u11["3"], horiz_first=False)
sb.wire(u11["4"], (u11["4"][0] + 7.62, u11["4"][1]))
sb.label("USB_D+", (u11["4"][0] + 7.62, u11["4"][1]))
# SBU1/SBU2 NC, GND & SHIELD -> GND
sb.no_connect(j3["A8"])
sb.no_connect(j3["B8"])
sb.add_pwr("GND", j3["A1"][0], j3["A1"][1])
sb.add_pwr("GND", j3["SH"][0], j3["SH"][1])

sw1 = sb.add_comp("Switch:SW_Push", "SW1", "BOOT_BTN", 294.64, 127.00, rot=0,
                  footprint="Button_Switch_SMD:SW_SPST_CK_RS282G05A3", lcsc="C318884", mpn="TS-1187A-B-A-B")
sw1_l, sw1_r = lr_pins(sw1)
sb.wire(sw1_l, (sw1_l[0] - 5.08, sw1_l[1]))
sb.label("BOOT", (sw1_l[0] - 5.08, sw1_l[1]))
sb.wire(sw1_r, (sw1_r[0] + 5.08, sw1_r[1]))
sb.add_pwr("GND", sw1_r[0] + 5.08, sw1_r[1])

# External Hardware Watchdog & 2.93V Brown-Out Supervisor (U10 TPS3823-33DBVR + J2 WDT_EN jumper)
# Remove J2 shunt to physically isolate /RESET from ESP32-C6 EN during JTAG debugging.
u10 = sb.add_comp("Power_Supervisor:TPS3823-xxDBV", "U10", "TPS3823-33DBVR", 281.94, 152.40, rot=0,
                  footprint="Package_TO_SOT_SMD:SOT-23-5", lcsc="C7719", mpn="TPS3823-33DBVR")
sb.add_pwr("+3V3", u10["5"][0], u10["5"][1])
sb.add_pwr("GND", u10["2"][0], u10["2"][1])
c23 = sb.add_comp("Device:C", "C23", "100nF", 271.78, 139.70, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
sb.wire_ortho(c23["1"], u10["5"], horiz_first=False)
sb.junction(u10["5"])
sb.add_pwr("GND", c23["2"][0], c23["2"][1])
sb.no_connect(u10["3"])  # ~MR has internal 52k pull-up
stub_label(u10["4"], -7.62, "WDT_WDI")
# 1k series resistor R13 (prevents push-pull contention with J3 RESET) -> J2 WDT_EN jumper -> RESET (EN)
r13 = sb.add_comp("Device:R", "R13", "1k", 297.18, u10["1"][1], rot=90,
                  footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C21190", mpn="0603WAF1001T5E")
r13_l, r13_r = lr_pins(r13)
sb.wire(u10["1"], r13_l)
j2 = sb.add_comp("Connector_Generic:Conn_01x02", "J2", "WDT_EN", 309.88, u10["1"][1], rot=0,
                 footprint="Connector_PinHeader_2.54mm:PinHeader_1x02_P2.54mm_Vertical_SMD_Pin1Left",
                 lcsc="C41417359", mpn="HX PZ2.54-1x2P TP-YQ")
sb.wire(r13_r, j2["1"])
sb.wire(j2["2"], (j2["2"][0] - 5.08, j2["2"][1]))
sb.label("RESET", (j2["2"][0] - 5.08, j2["2"][1]))

# ==============================================================================
# BLOCK 6: SENSORS (PIR EKMC1601111, RADAR HLK-LD2410C, LUX VEML6030)
# ==============================================================================
sb.text("6. SENSORS (PIR + 24GHz mmWave RADAR + LUX)", 20.32, 81.28)

# 6a. PIR EKMC1601111 (U4, standard Ø9.5mm white lens / Ø11mm base, dedicated 100R + 22uF RC filter off +3V3_SENS!)
u4 = sb.add_comp("loxone_presence:EKMC1603111", "U4", "EKMC1601111", 43.18, 101.60, rot=0,
                 footprint="loxone_presence:Panasonic_EKMC1603111", lcsc="C2684441", mpn="EKMC1601111")
r18 = sb.add_comp("Device:R", "R18", "100R", 25.40, u4["1"][1] - 2.54, rot=90,
                  footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C22775", mpn="0603WAF1000T5E")
r18_l, r18_r = lr_pins(r18)
sb.wire(r18_l, (r18_l[0] - 2.54, r18_l[1]))
sb.label("+3V3_SENS", (r18_l[0] - 2.54, r18_l[1]))
sb.wire_ortho(r18_r, u4["1"], horiz_first=True)
sb.wire(u4["1"], (u4["1"][0], u4["1"][1] - 5.08))
sb.add_pwr("PWR_FLAG", u4["1"][0], u4["1"][1] - 5.08)
sb.junction(u4["1"])
sb.add_pwr("GND", u4["3"][0], u4["3"][1])
stub_label(u4["2"], 12.70, "PIR_OUT")
c28 = sb.add_comp("Device:C", "C28", "22uF_16V", 30.48, 101.60, rot=0,
                  footprint="Capacitor_SMD:C_0805_2012Metric", lcsc="C45783", mpn="CL21A226MAQNNNE")
c14 = sb.add_comp("Device:C", "C14", "100nF", 35.56, 101.60, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
for cap in (c28, c14):
    sb.wire_ortho(cap["1"], (cap["1"][0], r18_r[1]), horiz_first=False)
    sb.junction((cap["1"][0], r18_r[1]))
    sb.add_pwr("GND", cap["2"][0], cap["2"][1])

# 6b. 24GHz mmWave Radar HLK-LD2410C (U5, powered from switched +5V_RADAR + 1k series R12 on RXD)
u5 = sb.add_comp("loxone_presence:HLK-LD2410C", "U5", "HLK-LD2410C", 48.26, 139.70, rot=0,
                 footprint="loxone_presence:HiLink_HLK-LD2410C", lcsc="C19723500", mpn="HLK-LD2410C-P")
sb.wire(u5["5"], (u5["5"][0], u5["5"][1] - 2.54))
sb.label("+5V_RADAR", (u5["5"][0], u5["5"][1] - 2.54))
sb.add_pwr("GND", u5["4"][0], u5["4"][1])
stub_label(u5["1"], -12.70, "UART1_RX")   # Radar TXD -> MCU UART1_RX
# 1k series resistor R12 on Radar RXD to prevent UART back-powering when +5V_RADAR is OFF
r12 = sb.add_comp("Device:R", "R12", "1k", 33.02, u5["2"][1], rot=90,
                  footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C21190", mpn="0603WAF1001T5E")
r12_l, r12_r = lr_pins(r12)
sb.wire(r12_r, u5["2"])
sb.wire(r12_l, (r12_l[0] - 5.08, r12_l[1]))
sb.label("UART1_TX", (r12_l[0] - 5.08, r12_l[1]))
stub_label(u5["3"], -12.70, "RADAR_OUT")  # Radar OUT -> MCU GPIO3
c15 = sb.add_comp("Device:C", "C15", "10uF", 63.50, 137.16, rot=0,
                  footprint="Capacitor_SMD:C_0805_2012Metric", lcsc="C15850", mpn="CL21A106KAYNNNE")
c16 = sb.add_comp("Device:C", "C16", "100nF", 71.12, 137.16, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
sb.wire(u5["5"], (71.12, u5["5"][1]))
sb.junction(u5["5"])
for cap in (c15, c16):
    sb.wire((cap["1"][0], u5["5"][1]), cap["1"])
    sb.junction((cap["1"][0], u5["5"][1]))
    sb.add_pwr("GND", cap["2"][0], cap["2"][1])

# 6c. Top-View Ambient Light Sensor VEML6030 (U6, 2.0x2.0mm OPLGA-6, ADDR=GND -> I2C 0x10, powered from +3V3_SENS)
u6 = sb.add_comp("loxone_presence:VEML6030", "U6", "VEML6030", 236.22, 154.94, rot=0,
                 footprint="loxone_presence:Vishay_VEML6030_2x2mm", lcsc="C132182", mpn="VEML6030")
sb.wire(u6["6"], (u6["6"][0], u6["6"][1] - 2.54))
sb.label("+3V3_SENS", (u6["6"][0], u6["6"][1] - 2.54))
# Tie GND (pin 1) and ADDR (pin 4) to GND -> selects I2C slave address 0x10
sb.wire(u6["1"], u6["4"])
sb.junction(u6["1"])
sb.add_pwr("GND", u6["1"][0], u6["1"][1])
sb.no_connect(u6["3"])  # INT unused
stub_label(u6["5"], -12.70, "I2C_SCL")
stub_label(u6["2"], -12.70, "I2C_SDA")
c17 = sb.add_comp("Device:C", "C17", "100nF", 248.92, 154.94, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
sb.wire_ortho(u6["6"], c17["1"], horiz_first=True)
sb.junction(u6["6"])
sb.add_pwr("GND", c17["2"][0], c17["2"][1])

# ==============================================================================
# BLOCK 7: MOUNTING HOLES (4x M2.5 NPTH, 2.7 mm drill)
# ==============================================================================
sb.text("7. MOUNTING HOLES (4x M2.5 NPTH)", 208.28, 175.26)
for i in range(4):
    sb.add_comp("Mechanical:MountingHole", f"H{i+1}", "M2.5_NPTH", 215.90 + i * 10.16, 182.88, rot=0,
                footprint="MountingHole:MountingHole_2.7mm_M2.5", in_bom="no", on_board="yes")

# ==============================================================================
# BLOCK 9: DEBUG TEST POINTS (10x B.Cu 1.0 mm SMD Probe Pads, DNP)
# ==============================================================================
sb.text("9. DEBUG TEST POINTS (B.Cu 1.0mm SMD PADS, DNP)", 20.32, 175.26)
tp_specs = [
    ("TP1",  "GND",       True),
    ("TP2",  "+5V",       True),
    ("TP3",  "+3V3",      True),
    ("TP4",  "+3V3_SENS", False),
    ("TP5",  "+5V_RADAR", False),
    ("TP6",  "I2C_SDA",   False),
    ("TP7",  "I2C_SCL",   False),
    ("TP8",  "PIR_OUT",   False),
    ("TP9",  "UART1_TX",  False),
    ("TP10", "UART1_RX",  False),
]
for idx, (ref, net_name, is_pwr) in enumerate(tp_specs):
    tpx = 25.40 + idx * 17.78
    tpy = 190.50
    tp = sb.add_comp("Connector:TestPoint", ref, net_name, tpx, tpy, rot=0,
                     footprint="TestPoint:TestPoint_Pad_D1.0mm", in_bom="no", on_board="yes")
    p1 = tp["1"]
    if is_pwr:
        sb.add_pwr(net_name, p1[0], p1[1])
    else:
        sb.wire(p1, (p1[0], p1[1] + 5.08))
        sb.label(net_name, (p1[0], p1[1] + 5.08))

# ==============================================================================
# BLOCK 8: OPTIONAL AIR QUALITY SENSORS (I2C: SCD41 CO2 0x62 + SGP41 VOC/NOx 0x59)
# ==============================================================================
sb.text("8. OPTIONAL AIR QUALITY (SCD41 CO2 + SGP41 VOC/NOx)", 309.88, 81.28)

# 8a. Sensirion SCD41 (CO2 photoacoustic NDIR, I2C 0x62, powered from switched +3V3_SENS + 10uF/100nF local decoupling for 205mA IR pulse)
u7 = sb.add_comp("Sensor_Gas:SCD41-D-R2", "U7", "SCD40-D-R2", 322.58, 104.14, rot=0,
                 footprint="Sensor:Sensirion_SCD4x-1EP_10.1x10.1mm_P1.25mm_EP4.8x4.8mm",
                 lcsc="C3659421", mpn="SCD40-D-R2")
sb.wire(u7["7"], (u7["7"][0], u7["7"][1] - 2.54))
sb.label("+3V3_SENS", (u7["7"][0], u7["7"][1] - 2.54))
sb.add_pwr("GND", u7["6"][0], u7["6"][1])
stub_label(u7["10"], 12.70, "I2C_SDA")
stub_label(u7["9"], 12.70, "I2C_SCL")
c26 = sb.add_comp("Device:C", "C26", "10uF", 302.26, 104.14, rot=0,
                  footprint="Capacitor_SMD:C_0805_2012Metric", lcsc="C15850", mpn="CL21A106KAYNNNE")
c18 = sb.add_comp("Device:C", "C18", "100nF", 309.88, 104.14, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
sb.wire_ortho(c26["1"], u7["7"], horiz_first=False)
sb.junction((c18["1"][0], u7["7"][1]))
sb.wire((c18["1"][0], u7["7"][1]), c18["1"])
sb.junction(u7["7"])
sb.add_pwr("GND", c26["2"][0], c26["2"][1])
sb.add_pwr("GND", c18["2"][0], c18["2"][1])

# 8b. Sensirion SGP41 (VOC + NOx index, I2C 0x59, VDDH=1uF + VDD=10R/100nF RC decoupling + Pin 4 tied to GND per datasheet)
u8 = sb.add_comp("loxone_presence:SGP41-D-R4", "U8", "SGP41-D-R4", 322.58, 147.32, rot=0,
                 footprint="loxone_presence:Sensirion_SGP41_DFN-6-1EP_2.44x2.44mm_P0.8mm",
                 lcsc="C3659325", mpn="SGP41-D-R4")
# VDDH (5) direct to +3V3_SENS with C27 (1uF); VDD (1) isolated via R17 (10R) + C19 (100nF)
sb.wire(u8["5"], (u8["5"][0], u8["5"][1] - 5.08))
sb.label("+3V3_SENS", (u8["5"][0], u8["5"][1] - 5.08))
r17 = sb.add_comp("Device:R", "R17", "10R", u8["1"][0] - 6.35, u8["5"][1] - 5.08, rot=90,
                  footprint="Resistor_SMD:R_0603_1608Metric", lcsc="C22859", mpn="0603WAF100JT5E")
r17_l, r17_r = lr_pins(r17)
sb.wire(r17_r, (u8["5"][0], u8["5"][1] - 5.08))
sb.junction((u8["5"][0], u8["5"][1] - 5.08))
sb.wire_ortho(r17_l, u8["1"], horiz_first=False)
c19 = sb.add_comp("Device:C", "C19", "100nF", u8["1"][0] - 13.97, 147.32, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C14663", mpn="CL10B104KB8NNNC")
sb.wire_ortho(c19["1"], u8["1"], horiz_first=False)
sb.junction(u8["1"])
sb.wire(u8["1"], (u8["1"][0], u8["1"][1] - 2.54))
sb.add_pwr("PWR_FLAG", u8["1"][0], u8["1"][1] - 2.54)
sb.add_pwr("GND", c19["2"][0], c19["2"][1])
c27 = sb.add_comp("Device:C", "C27", "1uF", 337.82, 147.32, rot=0,
                  footprint="Capacitor_SMD:C_0603_1608Metric", lcsc="C15849", mpn="CL10A105KB8NNNC")
sb.wire_ortho(u8["5"], c27["1"], horiz_first=True)
sb.junction(u8["5"])
sb.add_pwr("GND", c27["2"][0], c27["2"][1])
# Tie VSS (2) + EP (7) + R_GND (4) to GND
sb.wire(u8["2"], u8["7"])
sb.wire(u8["7"], u8["4"])
sb.junction(u8["2"])
sb.junction(u8["7"])
sb.add_pwr("GND", u8["2"][0], u8["2"][1])
stub_label(u8["3"], -10.16, "I2C_SDA")
stub_label(u8["6"], -10.16, "I2C_SCL")

# Assemble final .kicad_sch
lib_section = "\n".join("    " + b.replace("\n", "\n    ") for b in lib_blocks.values())
body = "\n".join(sb.items)

sch = f"""(kicad_sch
  (version 20231120)
  (generator "loxone_presence_gen")
  (generator_version "1.0")
  (uuid "{ROOT_UUID}")
  (paper "A3")
  (title_block
    (title "DIY Ceiling Presence + Air Quality Sensor (ESP32-C6 + USB-C)")
    (date "2026-12-21")
    (rev "2.4")
    (company "DIY / Antigravity")
    (comment 1 "50mm 4-layer circular PCB | PIR EKMC1601111 + 24GHz HLK-LD2410C + VEML6030 + SCD41/SGP41")
    (comment 2 "24V->5V LMR36510ADDA + USB-C OR-ing + Switched Sensor Rails + TPS3823 HW Watchdog")
  )
  (lib_symbols
{lib_section}
  )
{body}
  (sheet_instances
    (path "/" (page "1"))
  )
)
"""

out_path = HW / "loxone-presence-sensor.kicad_sch"
out_path.write_text(sch)
print(f"Wrote schematic to {out_path} ({len(sch)} bytes)")
