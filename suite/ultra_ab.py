"""Ultra tier — A. Electrical and B. Automotive. All-or-nothing scoring."""
import itertools
import math

from lqg.checks import E, LEN, N

CAT_A = "A. Electrical / circuit design"
CAT_B = "B. Automotive diagnostics"
ITEMS = []
REL = 0.004  # every field must be right, so allow for sensible intermediate rounding


def item(cat, id, title, prompt, golden, checks):
    ITEMS.append({"id": id, "category": cat, "tier": "ultra", "title": title, "kind": "json",
                  "prompt": prompt.strip(), "golden": golden, "checks": checks})


def solve(a, b):
    """Gauss-Jordan with partial pivoting."""
    n = len(b)
    m = [list(map(float, r)) + [float(v)] for r, v in zip(a, b)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(m[r][c]))
        m[c], m[p] = m[p], m[c]
        m[c] = [x / m[c][c] for x in m[c]]
        for r in range(n):
            if r != c:
                m[r] = [x - m[r][c] * y for x, y in zip(m[r], m[c])]
    return [r[n] for r in m]


# ---------------------------------------------------------------- A18 five-node network with a dependent source
A18_R = [("S", 1, 1.0), (1, 0, 2.2), (1, 2, 1.5), (2, 0, 3.3), (2, 3, 0.68), (3, 0, 4.7), (3, 4, 1.0), (4, 0, 1.8),
         (1, 4, 5.6), (5, 0, 2.7), (4, 5, 3.9)]  # kOhm
VS, GM, ISRC = 24.0, 0.5, 2.0  # V, mA/V, mA


def a18():
    g = [[0.0] * 5 for _ in range(5)]
    b = [0.0] * 5
    for p, q, r in A18_R:
        for x, y in ((p, q), (q, p)):
            if x in ("S", 0):
                continue
            g[x - 1][x - 1] += 1 / r
            if y == "S":
                b[x - 1] += VS / r
            elif y != 0:
                g[x - 1][y - 1] -= 1 / r
    # GM*(V2-V4) leaves node 3 and enters node 5; ISRC enters node 3
    g[2][1] += GM
    g[2][3] -= GM
    g[4][1] -= GM
    g[4][3] += GM
    b[2] += ISRC
    return solve(g, b)


v = a18()
a18g = {f"v{k + 1}": v[k] for k in range(5)}
a18g["dependent_source_ma"] = GM * (v[1] - v[3])
a18g["supply_power_mw"] = VS * (VS - v[0]) / 1.0
item(CAT_A, "A18", "Five-node network with a dependent source", """
DC circuit with ground (node 0) and nodes 1-5. An ideal 24 V source holds node S at +24 V relative to ground.

Resistors:

| Between | Value | Between | Value |
|---|---:|---|---:|
| S - 1 | 1.0 kΩ | 3 - 4 | 1.0 kΩ |
| 1 - 0 | 2.2 kΩ | 4 - 0 | 1.8 kΩ |
| 1 - 2 | 1.5 kΩ | 1 - 4 | 5.6 kΩ |
| 2 - 0 | 3.3 kΩ | 5 - 0 | 2.7 kΩ |
| 2 - 3 | 680 Ω | 4 - 5 | 3.9 kΩ |
| 3 - 0 | 4.7 kΩ | | |

Two more elements:
- An independent current source drives 2.0 mA from ground into node 3.
- A voltage-controlled current source takes a current of 0.5 mA/V × (V2 - V4) out of node 3 and delivers it into node 5.

Find the five node voltages (volts), the dependent source's current from node 3 to node 5 (mA, signed), and the power delivered by the 24 V source (mW). Give at least 4 significant digits.

Return JSON:
{"v1":0,"v2":0,"v3":0,"v4":0,"v5":0,"dependent_source_ma":0,"supply_power_mw":0}
""", a18g, [N(k, x, 0.002, REL) for k, x in a18g.items()])

# ---------------------------------------------------------------- A19 three CRCs by hand
FRAME = bytes([0x7E, 0x03, 0xA9, 0x5C, 0x10, 0xF4, 0x88, 0x3B, 0xD2, 0x61, 0x0F, 0xC7])


def crc_msb(data, width, poly, init, xorout):
    top, mask, c = 1 << (width - 1), (1 << width) - 1, init
    for byte in data:
        c ^= byte << (width - 8)
        for _ in range(8):
            c = ((c << 1) ^ poly) & mask if c & top else (c << 1) & mask
    return c ^ xorout


def crc_lsb(data, poly_reflected, init, xorout):
    c = init
    for byte in data:
        c ^= byte
        for _ in range(8):
            c = (c >> 1) ^ poly_reflected if c & 1 else c >> 1
    return c ^ xorout


assert crc_msb(b"123456789", 16, 0x1021, 0xFFFF, 0) == 0x29B1
assert crc_msb(b"123456789", 8, 0x1D, 0xFF, 0xFF) == 0x4B
assert crc_lsb(b"123456789", 0xA001, 0xFFFF, 0) == 0x4B37
a19g = {"crc8": f"{crc_msb(FRAME, 8, 0x1D, 0xFF, 0xFF):02X}", "crc16_ccitt": f"{crc_msb(FRAME, 16, 0x1021, 0xFFFF, 0):04X}",
        "crc16_modbus": f"{crc_lsb(FRAME, 0xA001, 0xFFFF, 0):04X}"}
item(CAT_A, "A19", "Three CRCs over one frame", f"""
A logic analyzer captured this 12-byte frame (hex, first byte sent first):

{" ".join(f"{b:02X}" for b in FRAME)}

Compute three checksums over all 12 bytes:

| Field | Width | Polynomial | Initial value | Bit order | Final XOR | Check value for ASCII "123456789" |
|---|---:|---|---|---|---|---|
| crc8 (SAE J1850) | 8 | 0x1D | 0xFF | MSB first, not reflected | 0xFF | 4B |
| crc16_ccitt (CCITT-FALSE) | 16 | 0x1021 | 0xFFFF | MSB first, not reflected | 0x0000 | 29B1 |
| crc16_modbus | 16 | 0x8005 (0xA001 reflected) | 0xFFFF | LSB first, input and output reflected | 0x0000 | 4B37 |

Give each as uppercase hex with no prefix, zero-padded to 2 or 4 digits. For crc16_modbus give the 16-bit register value, not the byte-swapped wire order.

Return JSON:
{{"crc8":"..","crc16_ccitt":"....","crc16_modbus":"...."}}
""", a19g, [E(k, x) for k, x in a19g.items()])

# ---------------------------------------------------------------- A20 relaxation oscillator with a changing charge path and supply step
CAP, RCH, RX, RDIS, RLEAK = 1e-6, 10e3, 22e3, 15e3, 100e3
VH, VL, VS1, VS2, TSTEP = 6.0, 2.5, 9.0, 7.0, 0.060


def charge_params(phase, vs):
    g = 1 / RCH + (1 / RX if phase % 3 == 0 else 0)
    gt = g + 1 / RLEAK
    return vs * g / gt, CAP / gt  # target voltage, time constant


def a20():
    dis_tau = CAP / (1 / RDIS + 1 / RLEAK)
    t, v0, phase, charging, ends, samples = 0.0, 0.0, 1, True, {}, {}
    want = [TSTEP, 0.120]
    while phase <= 7:
        if charging:
            tgt, tau = charge_params(phase, VS1 if t < TSTEP else VS2)
            dt = -tau * math.log((tgt - VH) / (tgt - v0)) if tgt > VH else math.inf
            if t < TSTEP < t + dt:
                dt, stop = TSTEP - t, False
            else:
                stop = True
        else:
            tgt, tau, stop = 0.0, dis_tau, True
            dt = tau * math.log(v0 / VL)
        for w in want:
            if t <= w <= t + dt and w not in samples:
                samples[w] = tgt + (v0 - tgt) * math.exp(-(w - t) / tau)
        v0 = tgt + (v0 - tgt) * math.exp(-dt / tau)
        t += dt
        if stop:
            if charging:
                ends[phase] = t
                charging = False
            else:
                charging, phase = True, phase + 1
    return ends, samples


ends, samples = a20()
a20g = {"charge1_end_ms": ends[1] * 1e3, "charge3_end_ms": ends[3] * 1e3, "v_at_60ms": samples[TSTEP],
        "charge6_end_ms": ends[6] * 1e3, "v_at_120ms": samples[0.120]}
item(CAT_A, "A20", "Oscillator with a switched charge path and a supply step", """
A 1.00 µF capacitor alternates between charge and discharge phases, controlled by an ideal comparator with fixed thresholds of 6.00 V and 2.50 V.

- Charge phase: the capacitor is connected to the supply through 10.0 kΩ. The phase ends the instant the capacitor reaches 6.00 V.
- Discharge phase: the supply path is off and the capacitor is connected to ground through 15.0 kΩ. The phase ends the instant it falls to 2.50 V, and the next charge phase starts.
- Charge phases are numbered 1, 2, 3, … In every charge phase whose number is a multiple of 3, an extra 22.0 kΩ is connected in parallel with the 10.0 kΩ charging resistor for that whole phase.
- A 100 kΩ leakage resistance sits across the capacitor (to ground) at ALL times, in both kinds of phase.
- The supply is 9.00 V until t = 60.0 ms, then instantly becomes 7.00 V and stays there. The thresholds do not change.
- At t = 0 the capacitor is at 0 V and charge phase 1 begins.

Find (times in ms from t = 0, voltages in V, at least 4 significant digits):
- charge1_end_ms, charge3_end_ms, charge6_end_ms: when charge phases 1, 3 and 6 end
- v_at_60ms, v_at_120ms: the capacitor voltage at t = 60.0 ms and t = 120.0 ms

Return JSON:
{"charge1_end_ms":0,"charge3_end_ms":0,"v_at_60ms":0,"charge6_end_ms":0,"v_at_120ms":0}
""", a20g, [N(k, x, 0.005, REL) for k, x in a20g.items()])

# ---------------------------------------------------------------- B11 Ravigneaux gearset
ZS1, ZS2, ZR = 28, 35, 77
FINAL, TIRE_M, KPH = 3.55, 2.04, 96.0


def ravigneaux(fixed):
    """Solve speeds of (S1, S2, C, R) from two gearset equations plus two constraints {element: speed}."""
    names = ["S1", "S2", "C", "R"]
    rows = [[ZS1, 0, ZR - ZS1, -ZR],   # double-pinion side: Zs1*(s1-c) = +Zr*(r-c)
            [0, ZS2, -(ZS2 + ZR), ZR]]  # single-pinion side: Zs2*(s2-c) = -Zr*(r-c)
    rhs = [0, 0]
    for el, sp in fixed:
        row = [0] * 4
        if isinstance(el, tuple):
            row[names.index(el[0])], row[names.index(el[1])] = 1, -1
        else:
            row[names.index(el)] = 1
        rows.append(row)
        rhs.append(sp)
    return dict(zip(names, solve(rows, rhs)))


g1 = ravigneaux([("S1", 1), ("C", 0)])
g2 = ravigneaux([("S1", 1), ("S2", 0)])
g4 = ravigneaux([("C", 1), ("S2", 0)])
gr = ravigneaux([("S2", 1), ("C", 0)])
out_rpm = KPH * 1000 / 60 / TIRE_M * FINAL
b11g = {"ratio_1st": 1 / g1["R"], "ratio_2nd": 1 / g2["R"], "ratio_4th": 1 / g4["R"], "ratio_reverse": 1 / gr["R"],
        "input_rpm_2nd": out_rpm / g2["R"], "carrier_rpm_2nd": out_rpm / g2["R"] * g2["C"],
        "input_rpm_4th": out_rpm / g4["R"], "s1_rpm_4th": out_rpm / g4["R"] * g4["S1"]}
item(CAT_B, "B11", "Ravigneaux gearset ratios and element speeds", f"""
An automatic transmission uses one Ravigneaux gearset:
- Small sun S1 ({ZS1} teeth) meshes with the short planets. The short planets mesh with the long planets.
- Large sun S2 ({ZS2} teeth) meshes directly with the long planets.
- The long planets mesh with the ring gear R ({ZR} teeth, internal).
- Both planet sets ride on one common carrier C. The ring gear is always the output.

| Gear | Driven by the input shaft | Held stationary |
|---|---|---|
| 1st | S1 | C |
| 2nd | S1 | S2 |
| 3rd | S1 and C together | - |
| 4th | C | S2 |
| Reverse | S2 | C |

The final drive ratio is {FINAL} and the tire's rolling circumference is {TIRE_M} m. Ignore all slip.

Compute:
- ratio_1st, ratio_2nd, ratio_4th, ratio_reverse: input speed / output speed (negative if the output turns opposite to the input)
- At a steady {KPH:.0f} km/h in 2nd gear: input_rpm_2nd and carrier_rpm_2nd
- At a steady {KPH:.0f} km/h in 4th gear: input_rpm_4th and s1_rpm_4th (the freewheeling small sun)

Speeds are signed; the output's direction of rotation is positive. Give at least 4 significant digits.

Return JSON:
{{"ratio_1st":0,"ratio_2nd":0,"ratio_4th":0,"ratio_reverse":0,"input_rpm_2nd":0,"carrier_rpm_2nd":0,"input_rpm_4th":0,"s1_rpm_4th":0}}
""", b11g, [N(k, x, 0.002, REL) for k, x in b11g.items()])

# ---------------------------------------------------------------- B12 two simultaneous faults
WIRES = {"W1": ("BAT", "N1"), "W2": ("N1", "N2"), "W3": ("N2", "N3"), "W4": ("N1", "N4"),
         "G1": ("N5", "GND"), "G2": ("N6", "N5")}
LOADS = {"L1": ("N2", "N5", 4.0), "L2": ("N3", "N6", 3.0), "L3": ("N4", "N6", 6.0)}
NODES = ["N1", "N2", "N3", "N4", "N5", "N6"]
WIRE_OK, LEAK = 1e-6, 1e7  # ohm; every node also sees a 10 MOhm meter to ground


def b12_volts(faults, off=()):
    """faults: {component: 'OPEN' | 'HIGH_RESISTANCE' | 'SHORTED_TURNS'}; off: loads unplugged."""
    g = [[0.0] * 6 for _ in range(6)]
    b = [0.0] * 6
    for i in range(6):
        g[i][i] += 1 / LEAK

    def add(p, q, r):
        for x, y in ((p, q), (q, p)):
            if x in ("BAT", "GND"):
                continue
            i = NODES.index(x)
            g[i][i] += 1 / r
            if y == "BAT":
                b[i] += 12.6 / r
            elif y != "GND":
                g[i][NODES.index(y)] -= 1 / r
    for w, (p, q) in WIRES.items():
        f = faults.get(w)
        if f != "OPEN":
            add(p, q, 0.8 if f == "HIGH_RESISTANCE" else WIRE_OK)
    for name, (p, q, r) in LOADS.items():
        f = faults.get(name)
        if f != "OPEN" and name not in off:
            add(p, q, r / 2 if f == "SHORTED_TURNS" else r)
    return solve(g, b)


FAULTS = [(w, f) for w in WIRES for f in ("OPEN", "HIGH_RESISTANCE")] + [(x, f) for x in LOADS for f in ("OPEN", "SHORTED_TURNS")]
TRIPLES = [dict(p) for p in itertools.combinations(FAULTS, 3) if len({c for c, _ in p}) == 3]
B12_TRUE = {"G2": "HIGH_RESISTANCE", "L1": "SHORTED_TURNS", "W2": "HIGH_RESISTANCE"}
B12_STATES = [("All loads connected", ()), ("L1 unplugged", ("L1",)), ("L3 unplugged", ("L3",))]
B12_POINTS = ["N3", "N4", "N6"]


def b12_readings(p):
    return [b12_volts(p, off)[NODES.index(n)] for _, off in B12_STATES for n in B12_POINTS]


b12_obs = [round(x, 2) for x in b12_readings(B12_TRUE)]
_v = b12_volts(B12_TRUE)
_n2, _n5 = _v[NODES.index("N2")], _v[NODES.index("N5")]
b12_g = {"faults": [{"component": k, "fault": f} for k, f in sorted(B12_TRUE.items())],
         "l1_current_a": (_n2 - _n5) / 2.0, "g2_power_w": (_v[NODES.index("N6")] - _n5) ** 2 / 0.8}
_head = " | ".join(n for n, _ in B12_STATES)
_rows = "\n".join(f"| {n} | " + " | ".join(f"{b12_obs[3 * k + i]:.2f}" for k in range(3)) + " |" for i, n in enumerate(B12_POINTS))
item(CAT_B, "B12", "Three simultaneous faults from voltage readings", f"""
A 12.6 V battery (ideal, negative at chassis ground) feeds three loads. Healthy wires have zero resistance.

Wires: W1 battery+ to N1; W2 N1 to N2; W3 N2 to N3; W4 N1 to N4; G2 N6 to N5; G1 N5 to chassis ground.
Loads (resistive): L1 (4.0 Ω) between N2 and N5; L2 (3.0 Ω) between N3 and N6; L3 (6.0 Ω) between N4 and N6.

EXACTLY THREE different components are faulty. The only possible faults are:
- any wire: OPEN, or HIGH_RESISTANCE (exactly 0.8 Ω)
- any load: OPEN, or SHORTED_TURNS (exactly half its normal resistance)

Only N3, N4 and N6 can be reached. Voltages to chassis ground, measured with a 10 MΩ meter (V):

| Point | {_head} |
|---|---:|---:|---:|
{_rows}

Exactly one set of three faults matches all nine readings within 0.03 V. Find it. Then, with all loads connected, compute the current through L1 (l1_current_a, amps) and the power dissipated in wire G2 (g2_power_w, watts).

Return JSON (faults in any order):
{{"faults":[{{"component":"..","fault":"OPEN | HIGH_RESISTANCE | SHORTED_TURNS"}}],"l1_current_a":0,"g2_power_w":0}}
""", b12_g, [E(f"faults[component={k}].fault", f) for k, f in B12_TRUE.items()] +
     [LEN("faults", 3), N("l1_current_a", b12_g["l1_current_a"], 0.03, 0.01), N("g2_power_w", b12_g["g2_power_w"], 0.05, 0.015)])
