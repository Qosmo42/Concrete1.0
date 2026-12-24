"""Hard tier — A. Electrical and B. Automotive."""
import math

from lqg.checks import B, E, F, N, to_num

CAT_A = "A. Electrical / circuit design"
CAT_B = "B. Automotive diagnostics"
ITEMS = []
REL = 0.001


def item(cat, id, title, prompt, golden, checks):
    for c in checks:
        if c.get("op") in ("num", "nums") and not c.get("rel"):
            c["rel"] = REL
    ITEMS.append({"id": id, "category": cat, "tier": "hard", "title": title, "kind": "json",
                  "prompt": prompt.strip(), "golden": golden, "checks": checks})


# ---------------------------------------------------------------- A14 unbalanced bridge (nodal analysis)
Vs, R1, R2, R3, R4, Rg = 10.0, 1000.0, 2200.0, 1500.0, 3900.0, 500.0
# [a11 a12; a21 a22] [Va Vb]^T = [b1 b2]
a11, a12, b1 = 1 / R1 + 1 / R2 + 1 / Rg, -1 / Rg, Vs / R1
a21, a22, b2 = -1 / Rg, 1 / R3 + 1 / R4 + 1 / Rg, Vs / R3
det = a11 * a22 - a12 * a21
Va = (b1 * a22 - a12 * b2) / det
Vb = (a11 * b2 - a21 * b1) / det
Ig = (Va - Vb) / Rg
Vth = Vs * R2 / (R1 + R2) - Vs * R4 / (R3 + R4)
Rth = R1 * R2 / (R1 + R2) + R3 * R4 / (R3 + R4)
a14 = {"va_open_v": Vs * R2 / (R1 + R2), "vb_open_v": Vs * R4 / (R3 + R4), "thevenin_v": Vth, "thevenin_ohms": Rth,
       "va_v": Va, "vb_v": Vb, "galvanometer_ua": Ig * 1e6, "r4_for_balance_ohms": R3 * R2 / R1}
item(CAT_A, "A14", "Unbalanced Wheatstone bridge", """
An ideal 10.0 V source feeds a Wheatstone bridge:
- R1 = 1.0 kΩ from +10 V to node a; R2 = 2.2 kΩ from node a to ground.
- R3 = 1.5 kΩ from +10 V to node b; R4 = 3.9 kΩ from node b to ground.
- A galvanometer with internal resistance Rg = 500 Ω connects node a to node b.

Compute:
- va_open_v, vb_open_v: node voltages with the galvanometer removed
- thevenin_v: (va_open - vb_open), and thevenin_ohms: the Thevenin resistance seen between a and b (source shorted)
- va_v, vb_v: node voltages with the galvanometer connected
- galvanometer_ua: current from a to b through the galvanometer, in µA (sign matters)
- r4_for_balance_ohms: the R4 value that would make the galvanometer current zero (other parts unchanged)

Return JSON:
{"va_open_v":0,"vb_open_v":0,"thevenin_v":0,"thevenin_ohms":0,"va_v":0,"vb_v":0,"galvanometer_ua":0,"r4_for_balance_ohms":0}
""", a14, [N(k, v, 0.002) for k, v in a14.items()])

# ---------------------------------------------------------------- A15 E24 gain-pair search
E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1]
VALS = sorted({round(v * 10 ** d) for v in E24 for d in (3, 4)} | {100000})


def best_pair(target):
    best = None
    for rf in VALS:
        for rg in VALS:
            g = 1 + rf / rg
            key = (abs(g - target), rf, rg)
            if best is None or key < best:
                best = key
    _, rf, rg = best
    return rf, rg, 1 + rf / rg


a15 = {}
chk = []
for name, target in (("g1", 7.35), ("g2", 3.1416)):
    rf, rg, g = best_pair(target)
    a15[name] = {"rf_ohms": rf, "rg_ohms": rg, "gain": g, "error_pct": (g - target) / target * 100}
    chk += [N(f"{name}.rf_ohms", rf, 0.5, w=2), N(f"{name}.rg_ohms", rg, 0.5, w=2), N(f"{name}.gain", g, 0.0005),
            N(f"{name}.error_pct", a15[name]["error_pct"], 0.002)]
item(CAT_A, "A15", "Closest E24 resistor pair for a gain", """
A non-inverting op-amp stage has gain G = 1 + Rf / Rg. Both resistors must be E24 values from 1.0 kΩ to 100 kΩ inclusive: the E24 mantissas (1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1) × 1 kΩ and × 10 kΩ, plus 100 kΩ.

For each target, find the pair minimizing |G - target|. Break ties by the smaller Rf, then the smaller Rg.
- g1: target 7.35
- g2: target 3.1416

Report each pair's gain and error_pct = (G - target) / target × 100.

Return JSON:
{"g1":{"rf_ohms":0,"rg_ohms":0,"gain":0,"error_pct":0},"g2":{"rf_ohms":0,"rg_ohms":0,"gain":0,"error_pct":0}}
""", a15, chk)

# ---------------------------------------------------------------- A16 NTC beta model through an ADC
R25, BETA, RFIX, VREF = 10000.0, 3950.0, 10000.0, 3.3


def t_from_r(r):
    return 1 / (1 / 298.15 + math.log(r / R25) / BETA) - 273.15


def r_from_t(t):
    return R25 * math.exp(BETA * (1 / (t + 273.15) - 1 / 298.15))


code = 2715
v = code / 4095 * VREF
r_ntc = RFIX * (VREF / v - 1)
r80 = r_from_t(80.0)
code80 = round(VREF * RFIX / (r80 + RFIX) / VREF * 4095)
p25 = (VREF / 2) ** 2 / R25
a16 = {"v_at_code": v, "r_ntc_ohms": r_ntc, "temp_c": t_from_r(r_ntc), "r_at_80c_ohms": r80, "code_at_80c": code80,
       "self_heat_power_mw": p25 * 1e3, "self_heat_error_c": p25 * 1e3 / 1.5}
item(CAT_A, "A16", "NTC thermistor through a divider and ADC", """
A 10 kΩ NTC thermistor (R25 = 10,000 Ω at 25 °C, Beta = 3950 K) sits on the TOP of a divider from 3.30 V; a fixed 10,000 Ω resistor goes from the ADC node to ground. A 12-bit ADC (0-4095, 3.30 V reference, code = V / 3.30 × 4095) reads the node. Use the Beta model R(T) = R25 × exp(Beta × (1/T - 1/298.15)) with T in kelvin; °C = K - 273.15.

Compute:
- v_at_code: node voltage for ADC code 2715
- r_ntc_ohms: thermistor resistance at that code
- temp_c: thermistor temperature at that code
- r_at_80c_ohms: thermistor resistance at 80.0 °C
- code_at_80c: ADC code at 80.0 °C, rounded to the nearest integer
- self_heat_power_mw: thermistor dissipation at 25 °C
- self_heat_error_c: self-heating temperature rise at 25 °C with a dissipation constant of 1.5 mW/°C

Return JSON:
{"v_at_code":0,"r_ntc_ohms":0,"temp_c":0,"r_at_80c_ohms":0,"code_at_80c":0,"self_heat_power_mw":0,"self_heat_error_c":0}
""", a16, [N("v_at_code", v, 0.001), N("r_ntc_ohms", r_ntc, 1.0), N("temp_c", a16["temp_c"], 0.05, w=2),
           N("r_at_80c_ohms", r80, 1.0),
           # true code is 3633.4; any R80 within the ±1 Ω allowed above may round to 3634, so both are correct
           F("code_at_80c = 3633 or 3634", lambda o: to_num(o.get("code_at_80c")) in (code80, code80 + 1), w=2), N("self_heat_power_mw", p25 * 1e3, 0.001),
           N("self_heat_error_c", a16["self_heat_error_c"], 0.001)])

# ---------------------------------------------------------------- A17 buck: inductor choice, DCM boundary, output ripple
vin, vout, fs, imax, imin = 24.0, 5.0, 300e3, 3.0, 0.2
D = vout / vin
lmin = (vin - vout) * D / (fs * 0.3 * imax)
LS = [4.7e-6, 6.8e-6, 10e-6, 15e-6, 22e-6, 33e-6]
L = min(x for x in LS if x >= lmin)
ripple = (vin - vout) * D / (fs * L)
vrip = ripple * (0.005 + 1 / (8 * fs * 22e-6))
a17 = {"duty": D, "l_min_uh": lmin * 1e6, "l_selected_uh": L * 1e6, "ripple_a": ripple, "peak_current_a": imax + ripple / 2,
       "ccm_boundary_load_a": ripple / 2, "min_load_mode": "DCM" if imin < ripple / 2 else "CCM", "output_ripple_mv": vrip * 1e3}
item(CAT_A, "A17", "Buck converter inductor and mode check", """
Ideal synchronous buck: Vin = 24.0 V, Vout = 5.0 V, fs = 300 kHz, load 0.20 A to 3.0 A. Use D = Vout / Vin and ΔI = (Vin - Vout) × D / (fs × L).

1. l_min_uh: inductance giving ripple equal to 30 % of the 3.0 A maximum load.
2. l_selected_uh: the smallest value from 4.7, 6.8, 10, 15, 22, 33 µH that is >= l_min_uh.
3. With the selected inductor: ripple_a, peak_current_a (at 3.0 A load), ccm_boundary_load_a (load current at the CCM/DCM boundary, = ΔI / 2).
4. min_load_mode: is the converter in CCM or DCM at the 0.20 A minimum load (treat it as a non-synchronous converter for this question)? CCM | DCM
5. output_ripple_mv: with a 22 µF output capacitor of 5 mΩ ESR, ΔV = ΔI × (ESR + 1 / (8 × fs × C)), in mV.

Return JSON:
{"duty":0,"l_min_uh":0,"l_selected_uh":0,"ripple_a":0,"peak_current_a":0,"ccm_boundary_load_a":0,"min_load_mode":"...","output_ripple_mv":0}
""", a17, [N("duty", D, 0.0005), N("l_min_uh", lmin * 1e6, 0.01), N("l_selected_uh", L * 1e6, 0.01, w=2),
           N("ripple_a", ripple, 0.002), N("peak_current_a", imax + ripple / 2, 0.002),
           N("ccm_boundary_load_a", ripple / 2, 0.002), E("min_load_mode", a17["min_load_mode"]),
           N("output_ripple_mv", vrip * 1e3, 0.05)])

# ---------------------------------------------------------------- B08 single-fault isolation (3 scenarios)
b08 = {"scenario_1": "WIRE_87_TO_S2_OPEN", "scenario_2": "ECM_DRIVER_NOT_GROUNDING", "scenario_3": "G102_OPEN"}
item(CAT_B, "B08", "Single-fault isolation from a wiring description", """
Cooling-fan circuit (all faults are single faults; "open" means infinite resistance):
- Battery + → fuse F1 (30 A) → splice S1. S1 feeds relay K1 contact pin 30 and, separately, the horn relay (horn circuit is otherwise independent).
- K1 contact pin 87 → wire → splice S2. S2 → left fan motor M1 (+) ; M1 (−) → ground G101. S2 → right fan motor M2 (+) ; M2 (−) → ground G102.
- Ignition → fuse F2 (10 A) → K1 coil pin 86; K1 coil pin 85 → ECM low-side driver (the ECM grounds pin 85 to command the fans on).
All voltages are measured to battery negative, key on, fans commanded on with a scan tool.

Candidate faults: F1_OPEN, F2_OPEN, K1_COIL_OPEN, K1_CONTACTS_STUCK_OPEN, WIRE_87_TO_S2_OPEN, M1_OPEN, M2_OPEN, G101_OPEN, G102_OPEN, ECM_DRIVER_NOT_GROUNDING.

Scenario 1: neither fan runs; K1 clicks when commanded; K1 pin 87 reads 12.4 V; M1 (+) and M2 (+) both read 0.0 V; the horn works.
Scenario 2: neither fan runs; K1 does not click; K1 pin 86 reads 12.4 V; K1 pin 85 reads 12.4 V.
Scenario 3: the left fan runs, the right fan does not; M2 (+) reads 12.3 V; M2 (−) reads 12.3 V.

For each scenario give the one candidate consistent with every observation.
Return JSON:
{"scenario_1":"...","scenario_2":"...","scenario_3":"..."}
""", b08, [E("scenario_1", "WIRE_87_TO_S2_OPEN"), E("scenario_2", "ECM_DRIVER_NOT_GROUNDING"), E("scenario_3", "G102_OPEN")])

# ---------------------------------------------------------------- B09 CAN signal decoding (Intel + Motorola)
data = [0x12, 0x34, 0x56, 0x78, 0x9A, 0xBC, 0xDE, 0xF0]


def intel(start, length):
    raw = 0
    for i in range(length):
        bit = start + i
        raw |= ((data[bit // 8] >> (bit % 8)) & 1) << i
    return raw


def motorola(start, length):
    raw, byte, bit = 0, start // 8, start % 8
    for _ in range(length):
        raw = (raw << 1) | ((data[byte] >> bit) & 1)
        if bit == 0:
            byte, bit = byte + 1, 7
        else:
            bit -= 1
    return raw


def signed(raw, length):
    return raw - (1 << length) if raw >> (length - 1) & 1 else raw


b09 = {"engine_speed_rpm": intel(0, 16) * 0.25, "coolant_temp_c": intel(16, 8) - 40, "throttle_pct": intel(24, 10) * 0.1,
       "torque_nm": signed(motorola(39, 12), 12) * 0.5, "gear": motorola(51, 4),
       "checksum_valid": (sum(data[:7]) & 0xFF) == data[7]}
item(CAT_B, "B09", "Decode CAN signals (Intel and Motorola byte order)", """
A CAN frame carries data bytes (byte 0 first): 12 34 56 78 9A BC DE F0 (hex).

Bit numbering: bit n of the frame is bit (n mod 8) of byte floor(n / 8), where bit 0 is the least significant bit of a byte.
- Intel (little-endian) signals: the start bit is the signal's LEAST significant bit; successive signal bits occupy frame bits start, start+1, start+2, ...
- Motorola (big-endian, DBC convention) signals: the start bit is the signal's MOST significant bit; successive bits move toward less significant bit positions within the byte, and after bit 0 of a byte continue at bit 7 of the NEXT byte.
Physical value = raw × factor + offset. "signed" means two's complement over the signal length.

| Signal | Order | Start bit | Length | Signed | Factor | Offset |
|---|---|---:|---:|---|---:|---:|
| engine_speed_rpm | Intel | 0 | 16 | no | 0.25 | 0 |
| coolant_temp_c | Intel | 16 | 8 | no | 1 | -40 |
| throttle_pct | Intel | 24 | 10 | no | 0.1 | 0 |
| torque_nm | Motorola | 39 | 12 | yes | 0.5 | 0 |
| gear | Motorola | 51 | 4 | no | 1 | 0 |

Also: checksum_valid = whether byte 7 equals (sum of bytes 0-6) mod 256.

Return JSON:
{"engine_speed_rpm":0,"coolant_temp_c":0,"throttle_pct":0,"torque_nm":0,"gear":0,"checksum_valid":false}
""", b09, [N("engine_speed_rpm", b09["engine_speed_rpm"], 0.01), N("coolant_temp_c", b09["coolant_temp_c"], 0.01),
           N("throttle_pct", b09["throttle_pct"], 0.01), N("torque_nm", b09["torque_nm"], 0.01, w=2),
           N("gear", b09["gear"], 0.01, w=2), B("checksum_valid", b09["checksum_valid"])])

# ---------------------------------------------------------------- B10 airflow / VE / injector pulse width
disp, rpm, map_kpa, iat_c, maf = 2.0e-3, 2500, 60.0, 30.0, 14.2
rho = map_kpa * 1000 / (287.05 * (iat_c + 273.15))
theo = disp * rpm / 2 / 60 * rho * 1000
ve = maf / theo * 100
fuel_gps = maf / 14.7
per_cyl_g = fuel_gps / (rpm / 2 / 60) / 4
inj_gps = 250 * 0.74 / 60
pw_ms = per_cyl_g / inj_gps * 1000
b10 = {"air_density_kg_m3": rho, "theoretical_airflow_gps": theo, "volumetric_efficiency_pct": ve,
       "maf_verdict": "PLAUSIBLE" if 75 <= ve <= 95 else ("MAF_LOW" if ve < 75 else "MAF_HIGH"),
       "fuel_flow_gps": fuel_gps, "fuel_per_cylinder_event_mg": per_cyl_g * 1000, "injector_pulse_width_ms": pw_ms,
       "injector_duty_pct": pw_ms / (2 * 60 / rpm * 1000) * 100}
item(CAT_B, "B10", "MAF plausibility and injector pulse width", """
A 2.0 L four-stroke, four-cylinder engine runs at 2,500 rpm with MAP 60.0 kPa (absolute) and intake air at 30.0 °C. The MAF sensor reports 14.2 g/s.

Use: air density (kg/m³) = P / (287.05 × T) with P in Pa and T in kelvin (°C + 273.15); theoretical airflow at 100 % VE = displacement (m³) × (rpm / 2) / 60 × density, which gives kg/s, so report it in g/s; VE = MAF / theoretical × 100. Every field ending in _gps is in grams per second.
For fueling use AFR 14.7:1 by mass, sequential injection (one injection per cylinder every two revolutions), injectors flowing 250 cc/min of fuel with density 0.74 g/cc, and no dead time.

Compute:
- air_density_kg_m3, theoretical_airflow_gps, volumetric_efficiency_pct
- maf_verdict: PLAUSIBLE if 75 <= VE <= 95, MAF_LOW if VE < 75, MAF_HIGH if VE > 95
- fuel_flow_gps (whole engine)
- fuel_per_cylinder_event_mg
- injector_pulse_width_ms
- injector_duty_pct: pulse width as a percentage of the time for two crankshaft revolutions

Return JSON:
{"air_density_kg_m3":0,"theoretical_airflow_gps":0,"volumetric_efficiency_pct":0,"maf_verdict":"...","fuel_flow_gps":0,"fuel_per_cylinder_event_mg":0,"injector_pulse_width_ms":0,"injector_duty_pct":0}
""", b10, [N("air_density_kg_m3", rho, 0.0005), N("theoretical_airflow_gps", theo, 0.01),
           N("volumetric_efficiency_pct", ve, 0.05), E("maf_verdict", b10["maf_verdict"]),
           N("fuel_flow_gps", fuel_gps, 0.001), N("fuel_per_cylinder_event_mg", per_cyl_g * 1000, 0.05),
           N("injector_pulse_width_ms", pw_ms, 0.005), N("injector_duty_pct", b10["injector_duty_pct"], 0.05)])
