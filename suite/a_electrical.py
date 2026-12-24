"""A. Electrical / circuit design."""
import math

from lqg.checks import B, E, F, I, L, N, S

CAT = "A. Electrical / circuit design"
ITEMS = []


REL_TOL = 0.001  # engineering quantities: 0.1 % relative tolerance (or the absolute tol, whichever is larger)


def item(id, title, prompt, golden, checks):
    for c in checks:
        if c.get("op") in ("num", "nums") and not c.get("rel"):
            c["rel"] = REL_TOL
    ITEMS.append({"id": id, "category": CAT, "title": title, "kind": "json",
                  "prompt": prompt.strip(), "golden": golden, "checks": checks})


# ---------------------------------------------------------------- A01
tvs = {"SMBJ26A": (26.0, 42.1), "SMBJ30A": (30.0, 48.4), "SMBJ33A": (33.0, 53.3), "SMBJ48A": (48.0, 77.4)}
a01 = {"parts": [], "recommended": None}
for p, (vrwm, vc) in tvs.items():
    a01["parts"].append({"part": p, "standoff_ok": vrwm >= 28.0, "clamp_ok": vc < 60.0,
                         "clamp_margin_v": round(60.0 - vc, 2)})
ok = [x for x in a01["parts"] if x["standoff_ok"] and x["clamp_ok"]]
a01["recommended"] = max(ok, key=lambda x: x["clamp_margin_v"])["part"]
chk = []
for x in a01["parts"]:
    sel = f"parts[part={x['part']}]"
    chk += [B(sel + ".standoff_ok", x["standoff_ok"]), B(sel + ".clamp_ok", x["clamp_ok"]),
            N(sel + ".clamp_margin_v", x["clamp_margin_v"])]
chk.append(E("recommended", a01["recommended"], w=2))
item("A01", "TVS selection against a 60 V converter", """
A 24 V nominal system rises to 28.0 V while charging. It feeds a DC-DC converter whose absolute-maximum input voltage is 60.0 V. Evaluate these TVS diodes:

| Part | VRWM (V) | VC(max) at rated pulse current (V) |
|---|---:|---:|
| SMBJ26A | 26.0 | 42.1 |
| SMBJ30A | 30.0 | 48.4 |
| SMBJ33A | 33.0 | 53.3 |
| SMBJ48A | 48.0 | 77.4 |

Rules:
- standoff_ok = VRWM >= 28.0 V (the TVS must not conduct at the maximum normal operating voltage).
- clamp_ok = VC(max) < 60.0 V.
- clamp_margin_v = 60.0 - VC(max) (may be negative).
- recommended = among parts with both checks true, the one with the largest clamp_margin_v; "NONE" if no part qualifies.

Return JSON:
{"parts":[{"part":"SMBJ26A","standoff_ok":true,"clamp_ok":true,"clamp_margin_v":0.0}, ...one object per part...],"recommended":"..."}
""", a01, chk)

# ---------------------------------------------------------------- A02
a02 = {"battery_positive_to": "DRAIN", "load_to": "SOURCE", "body_diode_anode": "DRAIN",
       "gate_to": "GROUND_VIA_RESISTOR", "zener_across": "GATE_SOURCE", "zener_required_at_24v": True,
       "vgs_when_on_v": -12.0, "fet_state_reverse_battery": "OFF"}
item("A02", "P-channel MOSFET reverse-battery protection", """
A P-channel MOSFET (VGS(max) = ±20 V) is used as a high-side reverse-battery protection switch between a battery and a load, in the standard arrangement where the body diode conducts at first power-up with correct polarity and the MOSFET then turns fully on.

Answer each field using only the allowed values:
- battery_positive_to: which MOSFET terminal connects to battery positive? DRAIN | SOURCE | GATE
- load_to: which MOSFET terminal connects to the load? DRAIN | SOURCE | GATE
- body_diode_anode: which terminal is the anode of a P-channel MOSFET's body diode? DRAIN | SOURCE
- gate_to: GROUND_VIA_RESISTOR | BATTERY_POSITIVE | LOAD_OUTPUT
- zener_across: where a gate-protection Zener must be placed: GATE_SOURCE | GATE_GROUND | DRAIN_SOURCE
- zener_required_at_24v: is the gate Zener required if the system battery is 24 V (up to 28 V)? true | false
- vgs_when_on_v: VGS in volts with a 12.0 V battery, correct polarity, MOSFET fully on, gate at 0 V, MOSFET drop neglected.
- fet_state_reverse_battery: ON | OFF

Return JSON:
{"battery_positive_to":"...","load_to":"...","body_diode_anode":"...","gate_to":"...","zener_across":"...","zener_required_at_24v":true,"vgs_when_on_v":0.0,"fet_state_reverse_battery":"..."}
""", a02, [E("battery_positive_to", "DRAIN"), E("load_to", "SOURCE"), E("body_diode_anode", "DRAIN"),
           E("gate_to", "GROUND_VIA_RESISTOR"), E("zener_across", "GATE_SOURCE"),
           B("zener_required_at_24v", True), N("vgs_when_on_v", -12.0, tol=0.05),
           E("fet_state_reverse_battery", "OFF")])

# ---------------------------------------------------------------- A03
P = (9.0 - 3.3) * 0.35
rise = P * 45
P5 = (5.0 - 3.3) * 0.35
a03 = {"case_9v": {"power_w": P, "rise_c": rise, "tj_c": 40 + rise, "exceeds_tj_max": 40 + rise > 125},
       "case_5v": {"power_w": P5, "rise_c": P5 * 45, "tj_c": 40 + P5 * 45, "exceeds_tj_max": False},
       "max_current_9v_a": (125 - 40) / 45 / (9.0 - 3.3)}
item("A03", "LDO dissipation and junction temperature", """
An LDO regulator supplies a 3.3 V rail drawing 0.350 A (ignore the LDO's ground current). Package thermal resistance junction-to-ambient is 45 °C/W, ambient is 40 °C, and maximum junction temperature is 125 °C.

Compute for input voltage 9.0 V (case_9v) and 5.0 V (case_5v):
- power_w: LDO dissipation
- rise_c: junction temperature rise above ambient
- tj_c: junction temperature
- exceeds_tj_max: true if tj_c > 125

Also compute max_current_9v_a: the maximum load current at 9.0 V input that keeps the junction at or below 125 °C.

Return JSON:
{"case_9v":{"power_w":0,"rise_c":0,"tj_c":0,"exceeds_tj_max":false},"case_5v":{"power_w":0,"rise_c":0,"tj_c":0,"exceeds_tj_max":false},"max_current_9v_a":0}
""", a03, [N("case_9v.power_w", P, 0.005), N("case_9v.rise_c", rise, 0.1), N("case_9v.tj_c", 40 + rise, 0.1),
           B("case_9v.exceeds_tj_max", True), N("case_5v.power_w", P5, 0.005), N("case_5v.rise_c", P5 * 45, 0.1),
           N("case_5v.tj_c", 40 + P5 * 45, 0.1), B("case_5v.exceeds_tj_max", False),
           N("max_current_9v_a", a03["max_current_9v_a"], 0.001)])

# ---------------------------------------------------------------- A04
ic = (12.0 - 0.2) / 400
ib = ic / 10
rb_max = (3.3 - 0.7) / ib
E12 = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2]
e12_all = sorted(v * 10 ** d for v in E12 for d in range(0, 7))
rb_sel = max(v for v in e12_all if v <= rb_max + 1e-9)
a04 = {"coil_current_ma": ic * 1000, "base_current_ma": ib * 1000, "rb_max_ohms": rb_max,
       "rb_selected_ohms": rb_sel, "base_current_with_selected_ma": 2.6 / rb_sel * 1000,
       "flyback_diode_cathode_to": "PLUS_12V"}
item("A04", "NPN relay driver base resistor", """
A 3.3 V microcontroller GPIO drives an NPN transistor (low-side switch) for a 12.0 V relay with a 400 Ω coil.
Assume VCE(sat) = 0.2 V, VBE = 0.7 V, GPIO high = 3.3 V, and design for a forced beta of 10 (IB = IC / 10).

Compute:
- coil_current_ma: coil current with the transistor saturated
- base_current_ma: required base current
- rb_max_ohms: the largest base resistor that still supplies that base current
- rb_selected_ohms: the largest E12 value (1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2 × powers of ten) not exceeding rb_max_ohms
- base_current_with_selected_ma: base current using rb_selected_ohms
- flyback_diode_cathode_to: which node the flyback diode's cathode connects to: PLUS_12V | GROUND | COLLECTOR

Return JSON:
{"coil_current_ma":0,"base_current_ma":0,"rb_max_ohms":0,"rb_selected_ohms":0,"base_current_with_selected_ma":0,"flyback_diode_cathode_to":"..."}
""", a04, [N("coil_current_ma", ic * 1000, 0.05), N("base_current_ma", ib * 1000, 0.01), N("rb_max_ohms", rb_max, 1.0),
           N("rb_selected_ohms", rb_sel, 0.5, w=2), N("base_current_with_selected_ma", 2.6 / rb_sel * 1000, 0.01),
           E("flyback_diode_cathode_to", "PLUS_12V")])

# ---------------------------------------------------------------- A05
a05 = {"hot": {"measured_ohms": 235.0, "error_pct": 85 / 150 * 100, "within_5pct": False},
       "cold": {"measured_ohms": 2285.0, "error_pct": 85 / 2200 * 100, "within_5pct": True},
       "max_ron_for_1pct_at_150_ohms": 1.5}
item("A05", "Analog switch resistance in a resistance-measurement path", """
A sensor simulator switches a resistor into a circuit through an analog switch with an on-resistance of 85 Ω. An ohmmeter measures the complete series path (switch + resistor). Two settings are used: "hot" = 150 Ω and "cold" = 2200 Ω.

For each setting compute:
- measured_ohms
- error_pct: (measured - actual) / actual × 100
- within_5pct: true if error_pct <= 5

Then compute max_ron_for_1pct_at_150_ohms: the largest switch on-resistance that keeps the "hot" error at or below 1 %.

Return JSON:
{"hot":{"measured_ohms":0,"error_pct":0,"within_5pct":false},"cold":{"measured_ohms":0,"error_pct":0,"within_5pct":false},"max_ron_for_1pct_at_150_ohms":0}
""", a05, [N("hot.measured_ohms", 235), N("hot.error_pct", a05["hot"]["error_pct"], 0.01), B("hot.within_5pct", False),
           N("cold.measured_ohms", 2285), N("cold.error_pct", a05["cold"]["error_pct"], 0.01), B("cold.within_5pct", True),
           N("max_ron_for_1pct_at_150_ohms", 1.5)])

# ---------------------------------------------------------------- A06
step = 10000 / 127
code = round((2500 - 75) / step)
a06 = {"step_ohms": step, "code0_ohms": 75.0, "code127_ohms": 75 + 127 * step, "best_code_for_2500": code,
       "resistance_at_best_code_ohms": 75 + code * step, "can_reach_50_ohms": False}
item("A06", "Digital potentiometer as a rheostat", """
A 10 kΩ digital potentiometer has 128 wiper positions (codes 0-127) and 127 equal steps across exactly 10,000 Ω end-to-end. Wiper resistance is exactly 75 Ω. It is used as a rheostat (wiper to terminal B) where R(code) = 75 + code × step.

Compute:
- step_ohms
- code0_ohms
- code127_ohms
- best_code_for_2500: the integer code whose R(code) is closest to 2500 Ω
- resistance_at_best_code_ohms
- can_reach_50_ohms: whether any code gives R(code) <= 50 Ω

Return JSON:
{"step_ohms":0,"code0_ohms":0,"code127_ohms":0,"best_code_for_2500":0,"resistance_at_best_code_ohms":0,"can_reach_50_ohms":false}
""", a06, [N("step_ohms", step, 0.01), N("code0_ohms", 75), N("code127_ohms", 75 + 127 * step, 0.05),
           I("best_code_for_2500", code, w=2), N("resistance_at_best_code_ohms", 75 + code * step, 0.05),
           B("can_reach_50_ohms", False)])

# ---------------------------------------------------------------- A07
cur = 13.8 / 5.3
a07 = {"current_a": cur, "ground_drop_v": cur * 0.8, "load_voltage_v": cur * 4.5, "load_power_w": cur ** 2 * 4.5,
       "fault_power_w": cur ** 2 * 0.8, "normal_load_power_w": 13.8 ** 2 / 4.5,
       "load_power_pct_of_normal": cur ** 2 * 4.5 / (13.8 ** 2 / 4.5) * 100}
item("A07", "High-resistance ground fault", """
An ideal 13.8 V supply drives a 4.5 Ω resistive load. A corroded ground connection adds 0.8 Ω in series in the ground return. Do not round intermediate values.

Compute:
- current_a
- ground_drop_v: voltage across the 0.8 Ω fault
- load_voltage_v
- load_power_w (with the fault)
- fault_power_w: power dissipated in the fault
- normal_load_power_w: load power with no fault
- load_power_pct_of_normal: load_power_w / normal_load_power_w × 100

Return JSON:
{"current_a":0,"ground_drop_v":0,"load_voltage_v":0,"load_power_w":0,"fault_power_w":0,"normal_load_power_w":0,"load_power_pct_of_normal":0}
""", a07, [N(k, v, 0.01) for k, v in a07.items()])

# ---------------------------------------------------------------- A08
segs = {"BATT_POS_TO_FUSE": 0.04, "FUSE": 0.03, "FUSE_TO_RELAY": 0.71, "RELAY_CONTACTS": 0.09,
        "RELAY_TO_MOTOR": 0.05, "MOTOR_GROUND_TO_BATT_NEG": 0.12}
pos = sum(v for k, v in segs.items() if k != "MOTOR_GROUND_TO_BATT_NEG")
a08 = {"positive_side_total_v": pos, "ground_side_total_v": 0.12, "motor_terminal_voltage_v": 12.45 - pos - 0.12,
       "failing_segments": ["FUSE_TO_RELAY"], "positive_side_result": "FAIL", "ground_side_result": "PASS",
       "measure_when": "CIRCUIT_OPERATING"}
item("A08", "Voltage-drop survey of a motor circuit", """
A blower motor circuit is tested with the motor running. Battery voltage under load is 12.45 V. Measured voltage drops:

| Segment ID | Drop (V) |
|---|---:|
| BATT_POS_TO_FUSE | 0.04 |
| FUSE | 0.03 |
| FUSE_TO_RELAY | 0.71 |
| RELAY_CONTACTS | 0.09 |
| RELAY_TO_MOTOR | 0.05 |
| MOTOR_GROUND_TO_BATT_NEG | 0.12 |

Limits for this exercise: any single segment must be <= 0.20 V; the positive side total (all segments except MOTOR_GROUND_TO_BATT_NEG) must be <= 0.50 V; the ground side total must be <= 0.20 V.

Return JSON:
{"positive_side_total_v":0,"ground_side_total_v":0,"motor_terminal_voltage_v":0,"failing_segments":["..."],"positive_side_result":"PASS|FAIL","ground_side_result":"PASS|FAIL","measure_when":"CIRCUIT_OPERATING|CIRCUIT_OFF"}

failing_segments lists every segment ID that exceeds the single-segment limit. motor_terminal_voltage_v is the voltage across the motor terminals.
""", a08, [N("positive_side_total_v", pos), N("ground_side_total_v", 0.12), N("motor_terminal_voltage_v", 12.45 - pos - 0.12),
           S("failing_segments", ["FUSE_TO_RELAY"]), E("positive_side_result", "FAIL"),
           E("ground_side_result", "PASS"), E("measure_when", "CIRCUIT_OPERATING")])

# ---------------------------------------------------------------- A09
a09 = {"cal_register": 2560, "shunt_voltage_at_6a_mv": 60.0, "within_full_scale_at_6a": True,
       "max_measurable_current_a": 8.192, "power_lsb_w": 0.005, "shunt_dissipation_at_6a_w": 0.36,
       "current_register_at_4_5a": 22500, "shunt_voltage_register_at_4_5a": 18000}
item("A09", "INA226 calibration", """
An INA226 current monitor uses a 0.010 Ω shunt. Expected maximum current is 6.0 A. Use these datasheet facts:
- Shunt voltage full scale: ±81.92 mV; shunt voltage register LSB: 2.5 µV.
- CAL = 0.00512 / (Current_LSB × R_shunt).
- Power_LSB = 25 × Current_LSB.
- Current register value = current / Current_LSB.

Choose Current_LSB = 0.0002 A. Compute:
- cal_register (integer)
- shunt_voltage_at_6a_mv
- within_full_scale_at_6a
- max_measurable_current_a: current at which the shunt voltage reaches full scale
- power_lsb_w
- shunt_dissipation_at_6a_w
- current_register_at_4_5a (integer, at 4.5 A)
- shunt_voltage_register_at_4_5a (integer, at 4.5 A)

Return JSON:
{"cal_register":0,"shunt_voltage_at_6a_mv":0,"within_full_scale_at_6a":true,"max_measurable_current_a":0,"power_lsb_w":0,"shunt_dissipation_at_6a_w":0,"current_register_at_4_5a":0,"shunt_voltage_register_at_4_5a":0}
""", a09, [I("cal_register", 2560), N("shunt_voltage_at_6a_mv", 60.0), B("within_full_scale_at_6a", True),
           N("max_measurable_current_a", 8.192, 0.001), N("power_lsb_w", 0.005, 0.0001),
           N("shunt_dissipation_at_6a_w", 0.36, 0.001), I("current_register_at_4_5a", 22500),
           I("shunt_voltage_register_at_4_5a", 18000)])

# ---------------------------------------------------------------- A10
r1_min = 10000 * (15 / 3.3 - 1)
E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1]
e24_all = sorted(round(v * 10 ** d, 6) for v in E24 for d in range(0, 7))
r1 = min(v for v in e24_all if v >= r1_min)
v15 = 15 * 10000 / (r1 + 10000)
v12 = 12 * 10000 / (r1 + 10000)
a10 = {"r1_min_ohms": r1_min, "r1_selected_ohms": r1, "adc_voltage_at_15v": v15, "adc_code_at_12v": round(v12 / 3.3 * 4095),
       "input_volts_per_count": 3.3 / 4095 * (r1 + 10000) / 10000, "source_impedance_ohms": r1 * 10000 / (r1 + 10000)}
item("A10", "Voltage divider into a 12-bit ADC", """
A vehicle signal of 0-15.0 V must be read by a 12-bit ADC (codes 0-4095) with a 3.30 V reference. Use a two-resistor divider: R1 from the signal to the ADC pin, R2 = 10.0 kΩ from the ADC pin to ground. Ignore ADC input current.

Compute:
- r1_min_ohms: the smallest R1 that keeps the ADC pin at or below 3.30 V when the signal is 15.0 V
- r1_selected_ohms: the smallest E24 value (1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1 × powers of ten) that is >= r1_min_ohms
- adc_voltage_at_15v: ADC pin voltage at 15.0 V input, using r1_selected_ohms
- adc_code_at_12v: round(V_pin / 3.30 × 4095) for a 12.0 V input, using r1_selected_ohms
- input_volts_per_count: input-referred volts per ADC count, defined as (3.30 / 4095) × (R1 + R2) / R2
- source_impedance_ohms: the Thevenin resistance the ADC pin sees (R1 parallel R2)

Return JSON:
{"r1_min_ohms":0,"r1_selected_ohms":0,"adc_voltage_at_15v":0,"adc_code_at_12v":0,"input_volts_per_count":0,"source_impedance_ohms":0}
""", a10, [N("r1_min_ohms", r1_min, 1.0), N("r1_selected_ohms", r1, 0.5, w=2), N("adc_voltage_at_15v", v15, 0.001),
           I("adc_code_at_12v", a10["adc_code_at_12v"]), N("input_volts_per_count", a10["input_volts_per_count"], 0.00001),
           N("source_impedance_ohms", a10["source_impedance_ohms"], 1.0)])

# ---------------------------------------------------------------- A11
rmax = 1000e-9 / (0.8473 * 250e-12)
rmin = (3.3 - 0.4) / 0.003
opts = [680, 1000, 2200, 4700, 10000]
valid = [o for o in opts if rmin <= o <= rmax]
a11 = {"r_max_ohms": rmax, "r_min_ohms": rmin, "valid_options_ohms": valid, "selected_ohms": max(valid),
       "rise_time_ns": 0.8473 * max(valid) * 250e-12 * 1e9}
item("A11", "I2C pull-up resistor window", """
A 100 kHz I2C bus runs at VDD = 3.3 V with 250 pF total bus capacitance. Limits for this exercise:
- Rise time must be <= 1000 ns, with tr = 0.8473 × R × C.
- Low-level output voltage 0.4 V at a 3 mA sink current, so R >= (VDD - 0.4 V) / 3 mA.

Candidate resistors: 680, 1000, 2200, 4700, 10000 Ω.

Compute:
- r_max_ohms
- r_min_ohms
- valid_options_ohms: every candidate inside [r_min, r_max], ascending
- selected_ohms: the largest valid candidate (lowest power)
- rise_time_ns: rise time with selected_ohms

Return JSON:
{"r_max_ohms":0,"r_min_ohms":0,"valid_options_ohms":[0],"selected_ohms":0,"rise_time_ns":0}
""", a11, [N("r_max_ohms", rmax, 1.0), N("r_min_ohms", rmin, 0.5),
           {"path": "valid_options_ohms", "op": "nums", "value": valid, "tol": 0.5},
           N("selected_ohms", max(valid), 0.5), N("rise_time_ns", a11["rise_time_ns"], 0.5)])

# ---------------------------------------------------------------- A12
tau = 10e3 * 100e-9
tcross = -math.log(1 - 0.7) * tau
c_need = 5e-3 / (10e3 * -math.log(1 - 0.7))
E6n = [100, 150, 220, 330, 470, 680, 1000]
a12 = {"tau_ms": tau * 1e3, "t_cross_ms": tcross * 1e3, "t_99pct_ms": -math.log(0.01) * tau * 1e3,
       "cutoff_hz": 1 / (2 * math.pi * tau), "c_for_5ms_nf": c_need * 1e9,
       "c_selected_nf": min(v for v in E6n if v >= c_need * 1e9)}
item("A12", "RC debounce timing", """
A switch input uses an RC low-pass filter: R = 10 kΩ, C = 100 nF. When the switch opens, the capacitor charges from 0 V toward VDD = 3.3 V through R. A Schmitt-trigger input switches high at 0.7 × VDD.

Compute:
- tau_ms: time constant
- t_cross_ms: time from release until the input reaches 0.7 × VDD
- t_99pct_ms: time to reach 99 % of VDD
- cutoff_hz: the RC filter's -3 dB frequency
- c_for_5ms_nf: capacitance (nF, R unchanged) that makes t_cross exactly 5.0 ms
- c_selected_nf: the smallest value from 100, 150, 220, 330, 470, 680, 1000 nF that is >= c_for_5ms_nf

Return JSON:
{"tau_ms":0,"t_cross_ms":0,"t_99pct_ms":0,"cutoff_hz":0,"c_for_5ms_nf":0,"c_selected_nf":0}
""", a12, [N("tau_ms", 1.0, 0.001), N("t_cross_ms", tcross * 1e3, 0.005), N("t_99pct_ms", a12["t_99pct_ms"], 0.005),
           N("cutoff_hz", a12["cutoff_hz"], 0.05), N("c_for_5ms_nf", a12["c_for_5ms_nf"], 0.5),
           N("c_selected_nf", 470)])

# ---------------------------------------------------------------- A13
stmts = {
    "S1": ("Place the module so its PCB antenna is at the edge of the main board.", True),
    "S2": ("Pour ground copper under the antenna on inner layers to shield it.", False),
    "S3": ("Keep traces and vias out of the antenna keepout area on every layer.", True),
    "S4": ("Put a metal mounting screw directly over the antenna to ground it.", False),
    "S5": ("Route a fast SPI clock trace under the antenna on the bottom layer.", False),
    "S6": ("Use the keepout dimensions given in the module datasheet.", True),
    "S7": ("Suppress the keepout DRC error if routing is easier that way.", False),
    "S8": ("Letting the antenna part of the module overhang the board edge is acceptable.", True),
}
a13 = {"correct": sorted(k for k, (_, v) in stmts.items() if v)}
a13["incorrect"] = sorted(k for k, (_, v) in stmts.items() if not v)
listing = "\n".join(f"- {k}: {t}" for k, (t, _) in stmts.items())
chk13 = []
for k, (_, v) in stmts.items():
    def f(o, k=k, v=v):
        c = [str(x).strip().upper() for x in o.get("correct", [])]
        i = [str(x).strip().upper() for x in o.get("incorrect", [])]
        return (k in c and k not in i) if v else (k in i and k not in c)
    chk13.append(F(f"{k} classified {'correct' if v else 'incorrect'}", f))
item("A13", "Wi-Fi module PCB antenna layout rules", f"""
A board uses an ESP32 Wi-Fi module with an integrated PCB trace antenna. Classify each layout statement as good practice ("correct") or bad practice ("incorrect"):

{listing}

Every statement ID must appear in exactly one list. Return JSON:
{{"correct":["S.."],"incorrect":["S.."]}}
""", a13, chk13)
