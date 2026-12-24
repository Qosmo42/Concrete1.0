"""B. Automotive diagnostics."""
from lqg.checks import B, E, F, N

CAT = "B. Automotive diagnostics"
ITEMS = []


REL_TOL = 0.001  # engineering quantities: 0.1 % relative tolerance (or the absolute tol, whichever is larger)


def item(id, title, prompt, golden, checks):
    for c in checks:
        if c.get("op") in ("num", "nums") and not c.get("rel"):
            c["rel"] = REL_TOL
    ITEMS.append({"id": id, "category": CAT, "title": title, "kind": "json",
                  "prompt": prompt.strip(), "golden": golden, "checks": checks})


# ---------------------------------------------------------------- B01
def vsig(r):
    return 5.0 * r / (2490 + r)


b01 = {"v_0c": vsig(9420), "v_20c": vsig(3520), "v_90c": vsig(241), "open_circuit_v": 5.0,
       "open_circuit_dtc": "P0118", "short_to_ground_v": 0.0, "short_to_ground_dtc": "P0117",
       "scan_shows_minus_40c_means": "OPEN_CIRCUIT"}
item("B01", "ECT sensor voltage divider and circuit codes", """
An ECM feeds an engine coolant temperature (NTC) sensor from a 5.00 V reference through an internal 2,490 Ω pull-up resistor; the sensor connects from the signal node to ground. Sensor resistance: 9,420 Ω at 0 °C, 3,520 Ω at 20 °C, 241 Ω at 90 °C. Assume an ideal ECM input.

Compute signal voltages, and answer the circuit-fault questions using only the allowed values:
- open_circuit_v: signal voltage with the sensor unplugged
- open_circuit_dtc: P0117 | P0118
- short_to_ground_v: signal voltage with the signal wire shorted to ground
- short_to_ground_dtc: P0117 | P0118
- scan_shows_minus_40c_means: a warm engine whose scan tool reads -40 °C coolant most likely has: OPEN_CIRCUIT | SHORT_TO_GROUND

Return JSON:
{"v_0c":0,"v_20c":0,"v_90c":0,"open_circuit_v":0,"open_circuit_dtc":"...","short_to_ground_v":0,"short_to_ground_dtc":"...","scan_shows_minus_40c_means":"..."}
""", b01, [N("v_0c", b01["v_0c"], 0.005), N("v_20c", b01["v_20c"], 0.005), N("v_90c", b01["v_90c"], 0.005),
           N("open_circuit_v", 5.0), E("open_circuit_dtc", "P0118"), N("short_to_ground_v", 0.0),
           E("short_to_ground_dtc", "P0117"), E("scan_shows_minus_40c_means", "OPEN_CIRCUIT")])

# ---------------------------------------------------------------- B02
b02 = {"reference_status": "PULLED_LOW", "fault_location": "MAP_SENSOR", "ecm_condemned": False,
       "why_multiple_codes": "SHARED_REFERENCE_PULLED_DOWN", "expected_reference_after_repair_v": 5.0}
item("B02", "Shared 5 V reference pulled down", """
A vehicle sets P0122 (TPS low), P0107 (MAP low), and P0532 (A/C pressure sensor low) at the same time. All three sensors share one 5 V reference circuit from the ECM, which splits at a harness splice to each sensor connector.

Measurements (key on, engine off), reference measured at the splice:
1. All sensors connected: 0.42 V.
2. TPS unplugged at its connector: 0.42 V.
3. TPS reconnected, MAP unplugged at its connector: 4.98 V.
4. MAP reconnected, A/C pressure sensor unplugged at its connector: 0.42 V.

Answer with allowed values only:
- reference_status (all connected): PULLED_LOW | NORMAL | HIGH
- fault_location: ECM_INTERNAL | TPS_SENSOR | MAP_SENSOR | AC_PRESSURE_SENSOR | HARNESS_ECM_TO_SPLICE
- ecm_condemned: should the ECM be replaced based on this data? true | false
- why_multiple_codes: SHARED_REFERENCE_PULLED_DOWN | MULTIPLE_SENSORS_FAILED | ECM_SOFTWARE_FAULT
- expected_reference_after_repair_v: number

Return JSON:
{"reference_status":"...","fault_location":"...","ecm_condemned":false,"why_multiple_codes":"...","expected_reference_after_repair_v":0}
""", b02, [E("reference_status", "PULLED_LOW"), E("fault_location", "MAP_SENSOR", w=2), B("ecm_condemned", False),
           E("why_multiple_codes", "SHARED_REFERENCE_PULLED_DOWN"), N("expected_reference_after_repair_v", 5.0, 0.1)])

# ---------------------------------------------------------------- B03
steps = {
    "P1": "Read and record the stabilized current after the sleep period.",
    "P2": "Verify the battery is fully charged and passes a load or conductance test.",
    "P3": "Wait the specified time for all modules to go to sleep, without opening doors.",
    "P4": "Measure the millivolt drop across each fuse to find the circuit that is drawing current.",
    "P5": "Install a low-amp clamp, or a series ammeter with a bypass switch so the circuit is never broken.",
    "P6": "Latch the door-ajar and hood switches closed and move the keys out of range.",
    "P7": "Compare the stabilized draw with the specification.",
    "P8": "Disconnect the identified circuit and confirm the draw falls below the specification.",
}
must_precede = [("P2", "P3"), ("P5", "P3"), ("P6", "P3"), ("P3", "P1"), ("P1", "P7"), ("P7", "P4"), ("P4", "P8"),
                ("P2", "P4")]
b03 = {"order": ["P2", "P5", "P6", "P3", "P1", "P7", "P4", "P8"]}


def _order(o):
    seq = [str(x).strip().upper() for x in o.get("order", [])]
    return seq if sorted(seq) == sorted(steps) else None


chk = [F("order is a permutation of P1-P8", lambda o: _order(o) is not None)]
for a, b in must_precede:
    chk.append(F(f"{a} before {b}", lambda o, a=a, b=b: (_order(o) is not None
                                                          and _order(o).index(a) < _order(o).index(b))))
listing = "\n".join(f"- {k}: {v}" for k, v in steps.items())
item("B03", "Parasitic-draw procedure ordering", f"""
A battery goes flat overnight. Put these parasitic-draw test steps into a correct working order:

{listing}

Return JSON with every step ID exactly once:
{{"order":["P.", "P.", ...]}}
""", b03, chk)

# ---------------------------------------------------------------- B04
b04 = {"feed_side_drop_v": 3.5, "motor_voltage_v": 8.75, "feed_resistance_ohms": 3.5 / 9.0,
       "feed_power_loss_w": 31.5, "faulted_side": "FEED", "next_step": "LOADED_VOLTAGE_DROP_BY_SEGMENT"}
item("B04", "High-resistance cooling-fan feed", """
A cooling fan runs slowly. With the fan running:
- Battery voltage (across the battery posts): 12.40 V.
- Fan connector positive pin to battery negative post: 8.90 V.
- Fan connector ground pin to battery negative post: 0.15 V.
- Fan current (clamp meter): 9.0 A.

Compute and answer with allowed values only:
- feed_side_drop_v: drop from battery positive to the fan positive pin
- motor_voltage_v: voltage across the fan motor terminals
- feed_resistance_ohms: resistance of the feed path
- feed_power_loss_w: power lost in the feed path
- faulted_side: FEED | GROUND | MOTOR
- next_step: REPLACE_FAN | REPLACE_RELAY | LOADED_VOLTAGE_DROP_BY_SEGMENT | CHECK_GROUND_STRAP

Return JSON:
{"feed_side_drop_v":0,"motor_voltage_v":0,"feed_resistance_ohms":0,"feed_power_loss_w":0,"faulted_side":"...","next_step":"..."}
""", b04, [N("feed_side_drop_v", 3.5), N("motor_voltage_v", 8.75), N("feed_resistance_ohms", 3.5 / 9, 0.002),
           N("feed_power_loss_w", 31.5, 0.05), E("faulted_side", "FEED"),
           E("next_step", "LOADED_VOLTAGE_DROP_BY_SEGMENT")])

# ---------------------------------------------------------------- B05
b05 = {"interpretation": "HIGH_RESISTANCE_BACKFEED", "can_power_the_lamp": False,
       "next_step": "PULL_OTHER_FUSES_ONE_AT_A_TIME", "bright_test_light_would_mean": "LOW_RESISTANCE_ALTERNATE_FEED"}
item("B05", "Backfeed with the fuse removed", """
With the parking-lamp fuse removed and the lamp switch on, a 10 MΩ digital voltmeter reads 9.1 V between the lamp feed wire and ground. A 21 W incandescent test light connected in the same place does not glow, and with it connected the voltmeter reads 0.3 V.
You need to find where this voltage is coming from.

Answer with allowed values only:
- interpretation: HIGH_RESISTANCE_BACKFEED | FULL_CURRENT_ALTERNATE_FEED | FUSE_STILL_INSTALLED | METER_FAULT
- can_power_the_lamp: can this backfeed path operate the parking lamps? true | false
- next_step: PULL_OTHER_FUSES_ONE_AT_A_TIME | REPLACE_LIGHTING_MODULE | REPLACE_LAMP_SWITCH | IGNORE_READING
- bright_test_light_would_mean: if the test light had lit brightly, this would indicate: LOW_RESISTANCE_ALTERNATE_FEED | HIGH_RESISTANCE_BACKFEED | OPEN_GROUND

Return JSON:
{"interpretation":"...","can_power_the_lamp":false,"next_step":"...","bright_test_light_would_mean":"..."}
""", b05, [E("interpretation", "HIGH_RESISTANCE_BACKFEED", w=2), B("can_power_the_lamp", False),
           E("next_step", "PULL_OTHER_FUSES_ONE_AT_A_TIME"),
           E("bright_test_light_would_mean", "LOW_RESISTANCE_ALTERNATE_FEED")])

# ---------------------------------------------------------------- B06
b06 = {"total_trim_idle_pct": 22.0, "total_trim_2500_pct": 4.0, "mixture_condition": "LEAN",
       "most_likely_cause": "VACUUM_LEAK", "restricted_fuel_filter_worse_at": "HIGH_LOAD"}
item("B06", "Fuel-trim interpretation", """
A warm engine with no misfires shows these bank 1 fuel trims:

| Condition | STFT | LTFT |
|---|---:|---:|
| Idle | +6 % | +16 % |
| 2,500 rpm steady, no load | +1 % | +3 % |

Total trim = STFT + LTFT. Answer with allowed values only:
- total_trim_idle_pct
- total_trim_2500_pct
- mixture_condition the ECM is correcting for: LEAN | RICH
- most_likely_cause: VACUUM_LEAK | WEAK_FUEL_PUMP | LEAKING_INJECTOR | MAF_OVER_REPORTING
- restricted_fuel_filter_worse_at: if the cause were instead a restricted fuel filter, where would trims be highest? IDLE | HIGH_LOAD

Return JSON:
{"total_trim_idle_pct":0,"total_trim_2500_pct":0,"mixture_condition":"...","most_likely_cause":"...","restricted_fuel_filter_worse_at":"..."}
""", b06, [N("total_trim_idle_pct", 22.0, 0.05), N("total_trim_2500_pct", 4.0, 0.05), E("mixture_condition", "LEAN"),
           E("most_likely_cause", "VACUUM_LEAK", w=2), E("restricted_fuel_filter_worse_at", "HIGH_LOAD")])

# ---------------------------------------------------------------- B07
b07 = {"expected_ohms": 60.0, "measured_120_means": "ONE_TERMINATOR_OR_BUS_OPEN", "three_terminators_ohms": 40.0,
       "recessive_differential_v": 0.0, "dominant_differential_v": 2.0}
item("B07", "CAN bus termination and levels", """
A high-speed CAN bus has two 120 Ω termination resistors, one at each end. Resistance is measured between CAN-H and CAN-L at the diagnostic connector with the battery disconnected. Nominal bus levels for this exercise: recessive CAN-H = CAN-L = 2.5 V; dominant CAN-H = 3.5 V, CAN-L = 1.5 V.

Answer with allowed values only:
- expected_ohms: healthy bus resistance
- measured_120_means: what a reading of 120 Ω would mean: NORMAL | ONE_TERMINATOR_OR_BUS_OPEN | CAN_H_SHORTED_TO_CAN_L | CAN_H_SHORTED_TO_GROUND
- three_terminators_ohms: reading if a third 120 Ω terminator were wrongly fitted
- recessive_differential_v: CAN-H minus CAN-L, recessive
- dominant_differential_v: CAN-H minus CAN-L, dominant

Return JSON:
{"expected_ohms":0,"measured_120_means":"...","three_terminators_ohms":0,"recessive_differential_v":0,"dominant_differential_v":0}
""", b07, [N("expected_ohms", 60.0, 0.5), E("measured_120_means", "ONE_TERMINATOR_OR_BUS_OPEN"),
           N("three_terminators_ohms", 40.0, 0.5), N("recessive_differential_v", 0.0), N("dominant_differential_v", 2.0)])
