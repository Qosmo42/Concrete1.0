# LLM Quality Grader prompt set

92 items · suite `8762012b05760d7f` · grader `lqg-1.0`

Each item is sent exactly as shown (JSON items get a fixed one-line format footer). Scoring is mechanical: JSON field checks, text-constraint checks, or hidden unit tests run in a sandbox.

---

# A. Electrical / circuit design

## A01 — TVS selection against a 60 V converter (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- parts[part=SMBJ26A].standoff_ok bool False
- parts[part=SMBJ26A].clamp_ok bool True
- parts[part=SMBJ26A].clamp_margin_v num 17.9 ±0.01 or ±0.1%
- parts[part=SMBJ30A].standoff_ok bool True
- parts[part=SMBJ30A].clamp_ok bool True
- parts[part=SMBJ30A].clamp_margin_v num 11.6 ±0.01 or ±0.1%
- parts[part=SMBJ33A].standoff_ok bool True
- parts[part=SMBJ33A].clamp_ok bool True
- parts[part=SMBJ33A].clamp_margin_v num 6.7 ±0.01 or ±0.1%
- parts[part=SMBJ48A].standoff_ok bool True
- parts[part=SMBJ48A].clamp_ok bool False
- parts[part=SMBJ48A].clamp_margin_v num -17.4 ±0.01 or ±0.1%
- recommended enum 'SMBJ30A' (weight 2)

## A02 — P-channel MOSFET reverse-battery protection (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- battery_positive_to enum 'DRAIN'
- load_to enum 'SOURCE'
- body_diode_anode enum 'DRAIN'
- gate_to enum 'GROUND_VIA_RESISTOR'
- zener_across enum 'GATE_SOURCE'
- zener_required_at_24v bool True
- vgs_when_on_v num -12.0 ±0.05 or ±0.1%
- fet_state_reverse_battery enum 'OFF'

## A03 — LDO dissipation and junction temperature (`json`)

**Prompt**

````text
An LDO regulator supplies a 3.3 V rail drawing 0.350 A (ignore the LDO's ground current). Package thermal resistance junction-to-ambient is 45 °C/W, ambient is 40 °C, and maximum junction temperature is 125 °C.

Compute for input voltage 9.0 V (case_9v) and 5.0 V (case_5v):
- power_w: LDO dissipation
- rise_c: junction temperature rise above ambient
- tj_c: junction temperature
- exceeds_tj_max: true if tj_c > 125

Also compute max_current_9v_a: the maximum load current at 9.0 V input that keeps the junction at or below 125 °C.

Return JSON:
{"case_9v":{"power_w":0,"rise_c":0,"tj_c":0,"exceeds_tj_max":false},"case_5v":{"power_w":0,"rise_c":0,"tj_c":0,"exceeds_tj_max":false},"max_current_9v_a":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- case_9v.power_w num 1.9949999999999999 ±0.005 or ±0.1%
- case_9v.rise_c num 89.77499999999999 ±0.1 or ±0.1%
- case_9v.tj_c num 129.77499999999998 ±0.1 or ±0.1%
- case_9v.exceeds_tj_max bool True
- case_5v.power_w num 0.595 ±0.005 or ±0.1%
- case_5v.rise_c num 26.775 ±0.1 or ±0.1%
- case_5v.tj_c num 66.775 ±0.1 or ±0.1%
- case_5v.exceeds_tj_max bool False
- max_current_9v_a num 0.3313840155945419 ±0.001 or ±0.1%

## A04 — NPN relay driver base resistor (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- coil_current_ma num 29.500000000000004 ±0.05 or ±0.1%
- base_current_ma num 2.95 ±0.01 or ±0.1%
- rb_max_ohms num 881.3559322033896 ±1.0 or ±0.1%
- rb_selected_ohms num 819.9999999999999 ±0.5 or ±0.1% (weight 2)
- base_current_with_selected_ma num 3.1707317073170738 ±0.01 or ±0.1%
- flyback_diode_cathode_to enum 'PLUS_12V'

## A05 — Analog switch resistance in a resistance-measurement path (`json`)

**Prompt**

````text
A sensor simulator switches a resistor into a circuit through an analog switch with an on-resistance of 85 Ω. An ohmmeter measures the complete series path (switch + resistor). Two settings are used: "hot" = 150 Ω and "cold" = 2200 Ω.

For each setting compute:
- measured_ohms
- error_pct: (measured - actual) / actual × 100
- within_5pct: true if error_pct <= 5

Then compute max_ron_for_1pct_at_150_ohms: the largest switch on-resistance that keeps the "hot" error at or below 1 %.

Return JSON:
{"hot":{"measured_ohms":0,"error_pct":0,"within_5pct":false},"cold":{"measured_ohms":0,"error_pct":0,"within_5pct":false},"max_ron_for_1pct_at_150_ohms":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- hot.measured_ohms num 235 ±0.01 or ±0.1%
- hot.error_pct num 56.666666666666664 ±0.01 or ±0.1%
- hot.within_5pct bool False
- cold.measured_ohms num 2285 ±0.01 or ±0.1%
- cold.error_pct num 3.8636363636363633 ±0.01 or ±0.1%
- cold.within_5pct bool True
- max_ron_for_1pct_at_150_ohms num 1.5 ±0.01 or ±0.1%

## A06 — Digital potentiometer as a rheostat (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- step_ohms num 78.74015748031496 ±0.01 or ±0.1%
- code0_ohms num 75 ±0.01 or ±0.1%
- code127_ohms num 10075.0 ±0.05 or ±0.1%
- best_code_for_2500 int 31 (weight 2)
- resistance_at_best_code_ohms num 2515.944881889764 ±0.05 or ±0.1%
- can_reach_50_ohms bool False

## A07 — High-resistance ground fault (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- current_a num 2.6037735849056607 ±0.01 or ±0.1%
- ground_drop_v num 2.0830188679245287 ±0.01 or ±0.1%
- load_voltage_v num 11.716981132075473 ±0.01 or ±0.1%
- load_power_w num 30.50836596653614 ±0.01 or ±0.1%
- fault_power_w num 5.42370950516198 ±0.01 or ±0.1%
- normal_load_power_w num 42.32000000000001 ±0.01 or ±0.1%
- load_power_pct_of_normal num 72.08971164115343 ±0.01 or ±0.1%

## A08 — Voltage-drop survey of a motor circuit (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- positive_side_total_v num 0.92 ±0.01 or ±0.1%
- ground_side_total_v num 0.12 ±0.01 or ±0.1%
- motor_terminal_voltage_v num 11.41 ±0.01 or ±0.1%
- failing_segments set ['FUSE_TO_RELAY']
- positive_side_result enum 'FAIL'
- ground_side_result enum 'PASS'
- measure_when enum 'CIRCUIT_OPERATING'

## A09 — INA226 calibration (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- cal_register int 2560
- shunt_voltage_at_6a_mv num 60.0 ±0.01 or ±0.1%
- within_full_scale_at_6a bool True
- max_measurable_current_a num 8.192 ±0.001 or ±0.1%
- power_lsb_w num 0.005 ±0.0001 or ±0.1%
- shunt_dissipation_at_6a_w num 0.36 ±0.001 or ±0.1%
- current_register_at_4_5a int 22500
- shunt_voltage_register_at_4_5a int 18000

## A10 — Voltage divider into a 12-bit ADC (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- r1_min_ohms num 35454.545454545456 ±1.0 or ±0.1%
- r1_selected_ohms num 36000.0 ±0.5 or ±0.1% (weight 2)
- adc_voltage_at_15v num 3.260869565217391 ±0.001 or ±0.1%
- adc_code_at_12v int 3237
- input_volts_per_count num 0.0037069597069597075 ±1e-05 or ±0.1%
- source_impedance_ohms num 7826.086956521739 ±1.0 or ±0.1%

## A11 — I2C pull-up resistor window (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- r_max_ohms num 4720.878083323498 ±1.0 or ±0.1%
- r_min_ohms num 966.6666666666666 ±0.5 or ±0.1%
- valid_options_ohms nums [1000, 2200, 4700] ±0.5 or ±0.1%
- selected_ohms num 4700 ±0.5 or ±0.1%
- rise_time_ns num 995.5775000000002 ±0.5 or ±0.1%

## A12 — RC debounce timing (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- tau_ms num 1.0 ±0.001 or ±0.1%
- t_cross_ms num 1.203972804325936 ±0.005 or ±0.1%
- t_99pct_ms num 4.605170185988091 ±0.005 or ±0.1%
- cutoff_hz num 159.15494309189532 ±0.05 or ±0.1%
- c_for_5ms_nf num 415.2917725412687 ±0.5 or ±0.1%
- c_selected_nf num 470 ±0.01 or ±0.1%

## A13 — Wi-Fi module PCB antenna layout rules (`json`)

**Prompt**

````text
A board uses an ESP32 Wi-Fi module with an integrated PCB trace antenna. Classify each layout statement as good practice ("correct") or bad practice ("incorrect"):

- S1: Place the module so its PCB antenna is at the edge of the main board.
- S2: Pour ground copper under the antenna on inner layers to shield it.
- S3: Keep traces and vias out of the antenna keepout area on every layer.
- S4: Put a metal mounting screw directly over the antenna to ground it.
- S5: Route a fast SPI clock trace under the antenna on the bottom layer.
- S6: Use the keepout dimensions given in the module datasheet.
- S7: Suppress the keepout DRC error if routing is easier that way.
- S8: Letting the antenna part of the module overhang the board edge is acceptable.

Every statement ID must appear in exactly one list. Return JSON:
{"correct":["S.."],"incorrect":["S.."]}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- S1 classified correct
- S2 classified incorrect
- S3 classified correct
- S4 classified incorrect
- S5 classified incorrect
- S6 classified correct
- S7 classified incorrect
- S8 classified correct

## A14 — Unbalanced Wheatstone bridge (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- va_open_v num 6.875 ±0.002 or ±0.1%
- vb_open_v num 7.222222222222222 ±0.002 or ±0.1%
- thevenin_v num -0.3472222222222223 ±0.002 or ±0.1%
- thevenin_ohms num 1770.8333333333333 ±0.002 or ±0.1%
- va_v num 6.980122324159022 ±0.002 or ±0.1%
- vb_v num 7.056574923547401 ±0.002 or ±0.1%
- galvanometer_ua num -152.90519877675735 ±0.002 or ±0.1%
- r4_for_balance_ohms num 3300.0 ±0.002 or ±0.1%

## A15 — Closest E24 resistor pair for a gain (`json`)

**Prompt**

````text
A non-inverting op-amp stage has gain G = 1 + Rf / Rg. Both resistors must be E24 values from 1.0 kΩ to 100 kΩ inclusive: the E24 mantissas (1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1) × 1 kΩ and × 10 kΩ, plus 100 kΩ.

For each target, find the pair minimizing |G - target|. Break ties by the smaller Rf, then the smaller Rg.
- g1: target 7.35
- g2: target 3.1416

Report each pair's gain and error_pct = (G - target) / target × 100.

Return JSON:
{"g1":{"rf_ohms":0,"rg_ohms":0,"gain":0,"error_pct":0},"g2":{"rf_ohms":0,"rg_ohms":0,"gain":0,"error_pct":0}}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- g1.rf_ohms num 43000 ±0.5 or ±0.1% (weight 2)
- g1.rg_ohms num 6800 ±0.5 or ±0.1% (weight 2)
- g1.gain num 7.323529411764706 ±0.0005 or ±0.1%
- g1.error_pct num -0.36014405762304796 ±0.002 or ±0.1%
- g2.rf_ohms num 12000 ±0.5 or ±0.1% (weight 2)
- g2.rg_ohms num 5600 ±0.5 or ±0.1% (weight 2)
- g2.gain num 3.142857142857143 ±0.0005 or ±0.1%
- g2.error_pct num 0.04001600640256066 ±0.002 or ±0.1%

## A16 — NTC thermistor through a divider and ADC (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- v_at_code num 2.1879120879120877 ±0.001 or ±0.1%
- r_ntc_ohms num 5082.8729281767955 ±1.0 or ±0.1%
- temp_c num 41.04884974563316 ±0.05 or ±0.1% (weight 2)
- r_at_80c_ohms num 1270.3202348436205 ±1.0 or ±0.1%
- code_at_80c = 3633 or 3634 (weight 2)
- self_heat_power_mw num 0.27225 ±0.001 or ±0.1%
- self_heat_error_c num 0.1815 ±0.001 or ±0.1%

## A17 — Buck converter inductor and mode check (`json`)

**Prompt**

````text
Ideal synchronous buck: Vin = 24.0 V, Vout = 5.0 V, fs = 300 kHz, load 0.20 A to 3.0 A. Use D = Vout / Vin and ΔI = (Vin - Vout) × D / (fs × L).

1. l_min_uh: inductance giving ripple equal to 30 % of the 3.0 A maximum load.
2. l_selected_uh: the smallest value from 4.7, 6.8, 10, 15, 22, 33 µH that is >= l_min_uh.
3. With the selected inductor: ripple_a, peak_current_a (at 3.0 A load), ccm_boundary_load_a (load current at the CCM/DCM boundary, = ΔI / 2).
4. min_load_mode: is the converter in CCM or DCM at the 0.20 A minimum load (treat it as a non-synchronous converter for this question)? CCM | DCM
5. output_ripple_mv: with a 22 µF output capacitor of 5 mΩ ESR, ΔV = ΔI × (ESR + 1 / (8 × fs × C)), in mV.

Return JSON:
{"duty":0,"l_min_uh":0,"l_selected_uh":0,"ripple_a":0,"peak_current_a":0,"ccm_boundary_load_a":0,"min_load_mode":"...","output_ripple_mv":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- duty num 0.20833333333333334 ±0.0005 or ±0.1%
- l_min_uh num 14.660493827160494 ±0.01 or ±0.1%
- l_selected_uh num 15.0 ±0.01 or ±0.1% (weight 2)
- ripple_a num 0.8796296296296297 ±0.002 or ±0.1%
- peak_current_a num 3.439814814814815 ±0.002 or ±0.1%
- ccm_boundary_load_a num 0.4398148148148148 ±0.002 or ±0.1%
- min_load_mode enum 'DCM'
- output_ripple_mv num 21.057800224466895 ±0.05 or ±0.1%

## A18 — Five-node network with a dependent source (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- v1 num 12.829616072024118 ±0.002 or ±0.4%
- v2 num 7.030435326607608 ±0.002 or ±0.4%
- v3 num 5.850169152956118 ±0.002 or ±0.4%
- v4 num 4.582945405217951 ±0.002 or ±0.4%
- v5 num 3.827270762152275 ±0.002 or ±0.4%
- dependent_source_ma num 1.2237449606948285 ±0.002 or ±0.4%
- supply_power_mw num 268.08921427142116 ±0.002 or ±0.4%

## A19 — Three CRCs over one frame (`json`)

**Prompt**

````text
A logic analyzer captured this 12-byte frame (hex, first byte sent first):

7E 03 A9 5C 10 F4 88 3B D2 61 0F C7

Compute three checksums over all 12 bytes:

| Field | Width | Polynomial | Initial value | Bit order | Final XOR | Check value for ASCII "123456789" |
|---|---:|---|---|---|---|---|
| crc8 (SAE J1850) | 8 | 0x1D | 0xFF | MSB first, not reflected | 0xFF | 4B |
| crc16_ccitt (CCITT-FALSE) | 16 | 0x1021 | 0xFFFF | MSB first, not reflected | 0x0000 | 29B1 |
| crc16_modbus | 16 | 0x8005 (0xA001 reflected) | 0xFFFF | LSB first, input and output reflected | 0x0000 | 4B37 |

Give each as uppercase hex with no prefix, zero-padded to 2 or 4 digits. For crc16_modbus give the 16-bit register value, not the byte-swapped wire order.

Return JSON:
{"crc8":"..","crc16_ccitt":"....","crc16_modbus":"...."}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- crc8 enum '12'
- crc16_ccitt enum '9319'
- crc16_modbus enum '0ADF'

## A20 — Oscillator with a switched charge path and a supply step (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- charge1_end_ms num 12.01596218165745 ±0.005 or ±0.4%
- charge3_end_ms num 49.30818494034906 ±0.005 or ±0.4%
- v_at_60ms num 2.64336743522176 ±0.005 or ±0.4%
- charge6_end_ms num 139.37939201991156 ±0.005 or ±0.4%
- v_at_120ms num 4.125396928757191 ±0.005 or ±0.4%

---

# B. Automotive diagnostics

## B01 — ECT sensor voltage divider and circuit codes (`json`)

**Prompt**

````text
An ECM feeds an engine coolant temperature (NTC) sensor from a 5.00 V reference through an internal 2,490 Ω pull-up resistor; the sensor connects from the signal node to ground. Sensor resistance: 9,420 Ω at 0 °C, 3,520 Ω at 20 °C, 241 Ω at 90 °C. Assume an ideal ECM input.

Compute signal voltages, and answer the circuit-fault questions using only the allowed values:
- open_circuit_v: signal voltage with the sensor unplugged
- open_circuit_dtc: P0117 | P0118
- short_to_ground_v: signal voltage with the signal wire shorted to ground
- short_to_ground_dtc: P0117 | P0118
- scan_shows_minus_40c_means: a warm engine whose scan tool reads -40 °C coolant most likely has: OPEN_CIRCUIT | SHORT_TO_GROUND

Return JSON:
{"v_0c":0,"v_20c":0,"v_90c":0,"open_circuit_v":0,"open_circuit_dtc":"...","short_to_ground_v":0,"short_to_ground_dtc":"...","scan_shows_minus_40c_means":"..."}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- v_0c num 3.954659949622166 ±0.005 or ±0.1%
- v_20c num 2.928452579034942 ±0.005 or ±0.1%
- v_90c num 0.44123031856462835 ±0.005 or ±0.1%
- open_circuit_v num 5.0 ±0.01 or ±0.1%
- open_circuit_dtc enum 'P0118'
- short_to_ground_v num 0.0 ±0.01 or ±0.1%
- short_to_ground_dtc enum 'P0117'
- scan_shows_minus_40c_means enum 'OPEN_CIRCUIT'

## B02 — Shared 5 V reference pulled down (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- reference_status enum 'PULLED_LOW'
- fault_location enum 'MAP_SENSOR' (weight 2)
- ecm_condemned bool False
- why_multiple_codes enum 'SHARED_REFERENCE_PULLED_DOWN'
- expected_reference_after_repair_v num 5.0 ±0.1 or ±0.1%

## B03 — Parasitic-draw procedure ordering (`json`)

**Prompt**

````text
A battery goes flat overnight. Put these parasitic-draw test steps into a correct working order:

- P1: Read and record the stabilized current after the sleep period.
- P2: Verify the battery is fully charged and passes a load or conductance test.
- P3: Wait the specified time for all modules to go to sleep, without opening doors.
- P4: Measure the millivolt drop across each fuse to find the circuit that is drawing current.
- P5: Install a low-amp clamp, or a series ammeter with a bypass switch so the circuit is never broken.
- P6: Latch the door-ajar and hood switches closed and move the keys out of range.
- P7: Compare the stabilized draw with the specification.
- P8: Disconnect the identified circuit and confirm the draw falls below the specification.

Return JSON with every step ID exactly once:
{"order":["P.", "P.", ...]}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- order is a permutation of P1-P8
- P2 before P3
- P5 before P3
- P6 before P3
- P3 before P1
- P1 before P7
- P7 before P4
- P4 before P8
- P2 before P4

## B04 — High-resistance cooling-fan feed (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- feed_side_drop_v num 3.5 ±0.01 or ±0.1%
- motor_voltage_v num 8.75 ±0.01 or ±0.1%
- feed_resistance_ohms num 0.3888888888888889 ±0.002 or ±0.1%
- feed_power_loss_w num 31.5 ±0.05 or ±0.1%
- faulted_side enum 'FEED'
- next_step enum 'LOADED_VOLTAGE_DROP_BY_SEGMENT'

## B05 — Backfeed with the fuse removed (`json`)

**Prompt**

````text
With the parking-lamp fuse removed and the lamp switch on, a 10 MΩ digital voltmeter reads 9.1 V between the lamp feed wire and ground. A 21 W incandescent test light connected in the same place does not glow, and with it connected the voltmeter reads 0.3 V.
You need to find where this voltage is coming from.

Answer with allowed values only:
- interpretation: HIGH_RESISTANCE_BACKFEED | FULL_CURRENT_ALTERNATE_FEED | FUSE_STILL_INSTALLED | METER_FAULT
- can_power_the_lamp: can this backfeed path operate the parking lamps? true | false
- next_step: PULL_OTHER_FUSES_ONE_AT_A_TIME | REPLACE_LIGHTING_MODULE | REPLACE_LAMP_SWITCH | IGNORE_READING
- bright_test_light_would_mean: if the test light had lit brightly, this would indicate: LOW_RESISTANCE_ALTERNATE_FEED | HIGH_RESISTANCE_BACKFEED | OPEN_GROUND

Return JSON:
{"interpretation":"...","can_power_the_lamp":false,"next_step":"...","bright_test_light_would_mean":"..."}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- interpretation enum 'HIGH_RESISTANCE_BACKFEED' (weight 2)
- can_power_the_lamp bool False
- next_step enum 'PULL_OTHER_FUSES_ONE_AT_A_TIME'
- bright_test_light_would_mean enum 'LOW_RESISTANCE_ALTERNATE_FEED'

## B06 — Fuel-trim interpretation (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- total_trim_idle_pct num 22.0 ±0.05 or ±0.1%
- total_trim_2500_pct num 4.0 ±0.05 or ±0.1%
- mixture_condition enum 'LEAN'
- most_likely_cause enum 'VACUUM_LEAK' (weight 2)
- restricted_fuel_filter_worse_at enum 'HIGH_LOAD'

## B07 — CAN bus termination and levels (`json`)

**Prompt**

````text
A high-speed CAN bus has two 120 Ω termination resistors, one at each end. Resistance is measured between CAN-H and CAN-L at the diagnostic connector with the battery disconnected. Nominal bus levels for this exercise: recessive CAN-H = CAN-L = 2.5 V; dominant CAN-H = 3.5 V, CAN-L = 1.5 V.

Answer with allowed values only:
- expected_ohms: healthy bus resistance
- measured_120_means: what a reading of 120 Ω would mean: NORMAL | ONE_TERMINATOR_OR_BUS_OPEN | CAN_H_SHORTED_TO_CAN_L | CAN_H_SHORTED_TO_GROUND
- three_terminators_ohms: reading if a third 120 Ω terminator were wrongly fitted
- recessive_differential_v: CAN-H minus CAN-L, recessive
- dominant_differential_v: CAN-H minus CAN-L, dominant

Return JSON:
{"expected_ohms":0,"measured_120_means":"...","three_terminators_ohms":0,"recessive_differential_v":0,"dominant_differential_v":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- expected_ohms num 60.0 ±0.5 or ±0.1%
- measured_120_means enum 'ONE_TERMINATOR_OR_BUS_OPEN'
- three_terminators_ohms num 40.0 ±0.5 or ±0.1%
- recessive_differential_v num 0.0 ±0.01 or ±0.1%
- dominant_differential_v num 2.0 ±0.01 or ±0.1%

## B08 — Single-fault isolation from a wiring description (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- scenario_1 enum 'WIRE_87_TO_S2_OPEN'
- scenario_2 enum 'ECM_DRIVER_NOT_GROUNDING'
- scenario_3 enum 'G102_OPEN'

## B09 — Decode CAN signals (Intel and Motorola byte order) (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- engine_speed_rpm num 3332.5 ±0.01 or ±0.1%
- coolant_temp_c num 46 ±0.01 or ±0.1%
- throttle_pct num 63.2 ±0.01 or ±0.1%
- torque_nm num -810.5 ±0.01 or ±0.1% (weight 2)
- gear num 14 ±0.01 or ±0.1% (weight 2)
- checksum_valid bool False

## B10 — MAF plausibility and injector pulse width (`json`)

**Prompt**

````text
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

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- air_density_kg_m3 num 0.6895029468063129 ±0.0005 or ±0.1%
- theoretical_airflow_gps num 28.729289450263032 ±0.01 or ±0.1%
- volumetric_efficiency_pct num 49.42690986 ±0.05 or ±0.1%
- maf_verdict enum 'MAF_LOW'
- fuel_flow_gps num 0.9659863945578231 ±0.001 or ±0.1%
- fuel_per_cylinder_event_mg num 11.591836734693878 ±0.05 or ±0.1%
- injector_pulse_width_ms num 3.7595146166574738 ±0.005 or ±0.1%
- injector_duty_pct num 7.832322118036404 ±0.05 or ±0.1%

## B11 — Ravigneaux gearset ratios and element speeds (`json`)

**Prompt**

````text
An automatic transmission uses one Ravigneaux gearset:
- Small sun S1 (28 teeth) meshes with the short planets. The short planets mesh with the long planets.
- Large sun S2 (35 teeth) meshes directly with the long planets.
- The long planets mesh with the ring gear R (77 teeth, internal).
- Both planet sets ride on one common carrier C. The ring gear is always the output.

| Gear | Driven by the input shaft | Held stationary |
|---|---|---|
| 1st | S1 | C |
| 2nd | S1 | S2 |
| 3rd | S1 and C together | - |
| 4th | C | S2 |
| Reverse | S2 | C |

The final drive ratio is 3.55 and the tire's rolling circumference is 2.04 m. Ignore all slip.

Compute:
- ratio_1st, ratio_2nd, ratio_4th, ratio_reverse: input speed / output speed (negative if the output turns opposite to the input)
- At a steady 96 km/h in 2nd gear: input_rpm_2nd and carrier_rpm_2nd
- At a steady 96 km/h in 4th gear: input_rpm_4th and s1_rpm_4th (the freewheeling small sun)

Speeds are signed; the output's direction of rotation is positive. Give at least 4 significant digits.

Return JSON:
{"ratio_1st":0,"ratio_2nd":0,"ratio_4th":0,"ratio_reverse":0,"input_rpm_2nd":0,"carrier_rpm_2nd":0,"input_rpm_4th":0,"s1_rpm_4th":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- ratio_1st num 2.75 ±0.002 or ±0.4%
- ratio_2nd num 1.5468749999999998 ±0.002 or ±0.4%
- ratio_4th num 0.6875 ±0.002 or ±0.4%
- ratio_reverse num -2.2 ±0.002 or ±0.4%
- input_rpm_2nd num 4306.985294117646 ±0.002 or ±0.4%
- carrier_rpm_2nd num 1914.2156862745094 ±0.002 or ±0.4%
- input_rpm_4th num 1914.2156862745096 ±0.002 or ±0.4%
- s1_rpm_4th num 4306.985294117647 ±0.002 or ±0.4%

## B12 — Three simultaneous faults from voltage readings (`json`)

**Prompt**

````text
A 12.6 V battery (ideal, negative at chassis ground) feeds three loads. Healthy wires have zero resistance.

Wires: W1 battery+ to N1; W2 N1 to N2; W3 N2 to N3; W4 N1 to N4; G2 N6 to N5; G1 N5 to chassis ground.
Loads (resistive): L1 (4.0 Ω) between N2 and N5; L2 (3.0 Ω) between N3 and N6; L3 (6.0 Ω) between N4 and N6.

EXACTLY THREE different components are faulty. The only possible faults are:
- any wire: OPEN, or HIGH_RESISTANCE (exactly 0.8 Ω)
- any load: OPEN, or SHORTED_TURNS (exactly half its normal resistance)

Only N3, N4 and N6 can be reached. Voltages to chassis ground, measured with a 10 MΩ meter (V):

| Point | All loads connected | L1 unplugged | L3 unplugged |
|---|---:|---:|---:|
| N3 | 8.00 | 10.63 | 7.82 |
| N4 | 12.60 | 12.60 | 12.60 |
| N6 | 2.72 | 3.22 | 1.65 |

Exactly one set of three faults matches all nine readings within 0.03 V. Find it. Then, with all loads connected, compute the current through L1 (l1_current_a, amps) and the power dissipated in wire G2 (g2_power_w, watts).

Return JSON (faults in any order):
{"faults":[{"component":"..","fault":"OPEN | HIGH_RESISTANCE | SHORTED_TURNS"}],"l1_current_a":0,"g2_power_w":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- faults[component=G2].fault enum 'HIGH_RESISTANCE'
- faults[component=L1].fault enum 'SHORTED_TURNS'
- faults[component=W2].fault enum 'HIGH_RESISTANCE'
- faults len 3
- l1_current_a num 3.9978338987431328 ±0.03 or ±1%
- g2_power_w num 9.268290658290734 ±0.05 or ±1.5%

---

# C. Software: write code

## C01 — Projectile launch angles (TypeScript) (`code`/ts)

**Prompt**

````text
Implement in TypeScript:

  launchAngles(dx: number, dy: number, speed: number, g: number): number[]

A projectile starts at (0, 0) with launch speed `speed` and constant downward gravity `g`; x points right, y points up; no drag. Return every launch angle, in DEGREES, that makes the trajectory pass through (dx, dy), sorted ascending. Angles may be negative (aiming below horizontal). If the target is unreachable return []. If both solutions coincide return one angle.

Throw RangeError if any argument is not a finite number, or if dx <= 0, speed <= 0 or g <= 0.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/C01.mjs`; score = passed / total.

## C02 — Color utilities (TypeScript) (`code`/ts)

**Prompt**

````text
Implement in TypeScript:

- parseHex(s: string): [number, number, number]
  Accepts "#RRGGBB" or "#RGB" (hex digits, case-insensitive; "#f80" means "#ff8800"). Anything else, including non-strings, throws TypeError.
- mixHex(a: string, b: string, t: number): string
  Parse both colors (TypeError on bad colors). t must be a finite number in [0, 1], else RangeError. Each channel = Math.round(a + (b - a) × t). Return lowercase "#rrggbb".
- toRgba(hex: string, alpha: number): string
  alpha must be a finite number in [0, 1], else RangeError. Return "rgba(R, G, B, A)" with a comma+space separator, where A = Math.round(alpha × 100) / 100 converted with String() (so 0.5 -> "0.5", 1 -> "1", 0.333 -> "0.33").

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/C02.mjs`; score = passed / total.

## C03 — Destructible terrain crater (TypeScript) (`code`/ts)

**Prompt**

````text
Implement in TypeScript:

  carveCrater(heights: number[], cx: number, cy: number, r: number): number[]

heights[x] is the terrain height of column x (the column's position is the integer x), measured upward from the world bottom (y = 0). An explosion removes a circle centred at (cx, cy) with radius r. For each column x with |x - cx| < r:
  half = sqrt(r² - (x - cx)²); lo = max(0, cy - half); hi = cy + half
  removed = max(0, min(h, hi) - lo); new height = h - removed
(Terrain above the crater falls down to fill it.) Columns with |x - cx| >= r are unchanged.

Return a NEW array; do not modify the input. Throw RangeError if cx, cy or r is not finite, or r <= 0.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/C03.mjs`; score = passed / total.

## C04 — Cost-band summary with Decimal (Python) (`code`/python)

**Prompt**

````text
Implement in Python:

1. band_for(cost) -> str | None
   cost may be a string like "$1,234.50" (strip "$", "," and surrounding spaces), an int, or a decimal.Decimal. Convert to Decimal and round to cents with ROUND_HALF_UP BEFORE banding. Raise ValueError for strings that are not numbers (including ""). Return None for negative costs. Bands (inclusive, after rounding):
   "0-10": 0.00-10.00 | "10.01-50": 10.01-50.00 | "50.01-100": 50.01-100.00 | "100.01-500": 100.01-500.00 | "500.01+": 500.01 and above

2. summarize(rows) -> dict
   rows: list of dicts with string values "cost", "retail" (same currency format, rounded to cents ROUND_HALF_UP) and "qty" (integer string). A row with retail <= 0 is skipped and counted. Each remaining row is assigned to band_for(cost) and contributes retail × qty to "retail" and (retail - cost) × qty to "gp". Return:
   {"bands": {band_name: {"lines": int, "retail": Decimal, "gp": Decimal, "gp_pct": Decimal}}, "skipped": int}
   Only bands with at least one line appear. gp_pct = gp / retail × 100 quantized to 0.01 with ROUND_HALF_UP. All money values are Decimal (never float). summarize([]) == {"bands": {}, "skipped": 0}.

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/C04.py`; score = passed / total.

## C05 — KiCad DRC report summary (Python) (`code`/python)

**Prompt**

````text
Implement in Python:

  summarize_drc(report: dict) -> dict

report may contain "violations", "unconnected_items" and "schematic_parity" (lists; a missing key means an empty list). Each violation has "type", "severity" ("error" | "warning" | "ignore"), "description", and "items" (a list of {"description": str}).

Return exactly these keys:
- "errors", "warnings", "ignored": counts of violations by severity
- "unconnected": len(unconnected_items); "parity": len(schematic_parity)
- "by_type": [[type, count], ...] over non-ignored violations, sorted by count descending, then type ascending
- "top_refs": the 3 most frequent component references as [[ref, count], ...]. References are every match of the regex \b[A-Z]{1,3}[0-9]+\b in the item descriptions of non-ignored violations (each match counts once). Sort by count descending, then ref ascending (plain string order); return fewer if fewer exist.
- "exit_code": 1 if errors > 0 or unconnected > 0 or parity > 0, else 0 (warnings alone do not fail)

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/C05.py`; score = passed / total.

## C06 — Latest in-stock price per part (SQLite) (`code`/sql)

**Prompt**

````text
SQLite schema:

  parts(id INTEGER PRIMARY KEY, name TEXT)
  vendors(id INTEGER PRIMARY KEY, name TEXT)
  listings(id INTEGER PRIMARY KEY, part_id INTEGER REFERENCES parts(id), vendor_id INTEGER REFERENCES vendors(id), url TEXT)
  price_snapshots(id INTEGER PRIMARY KEY, listing_id INTEGER REFERENCES listings(id), captured_at TEXT /* ISO-8601 UTC, sorts lexically */, price_cents INTEGER, in_stock INTEGER /* 0 or 1 */)

Write one query returning, for each part, the cheapest CURRENT in-stock offer:
- A listing's current state is its latest snapshot (greatest captured_at; if two snapshots share the latest captured_at, the one with the higher id).
- Only listings whose current snapshot has in_stock = 1 qualify. Older snapshots must never be used, even if cheaper.
- Per part choose the qualifying listing with the lowest price_cents; ties go to the lower listing id.
- Parts with no qualifying listing are omitted.
- Columns exactly: part_id, part_name, vendor_name, price_cents. Order by part_id ascending.

Return only the query in a single ```sql code block. It must be one SQLite SELECT (or WITH ... SELECT) statement.
````

**Grading**

- Hidden tests: `suite/tests/C06.py`; score = passed / total.

## C07 — Inventory snapshot diff (TypeScript) (`code`/ts)

**Prompt**

````text
Implement in TypeScript:

  type Snap = { id: string; priceCents: number | null; inStock: boolean };
  diffSnapshots(prev: Snap[], curr: Snap[], minDropPct: number): Event[]

If an id appears more than once within one array, the last occurrence wins. Events (an object with exactly the listed fields):
- { id, type: "NEW" }: id only in curr.
- { id, type: "REMOVED" }: id only in prev.
- { id, type: "BACK_IN_STOCK" }: in both; prev out of stock, curr in stock.
- { id, type: "SOLD_OUT" }: in both; prev in stock, curr out of stock.
- { id, type: "PRICE_DROP", fromCents, toCents, dropPct }: in both; curr in stock; both prices non-null; prev price > 0; curr price < prev price; dropPct = (prev - curr) / prev × 100 >= minDropPct (compare unrounded). Report dropPct rounded to 2 decimals (Math.round(x × 100) / 100).
A listing can produce more than one event (e.g. BACK_IN_STOCK and PRICE_DROP). Sort by id ascending, then type ascending (plain string comparison). Throw RangeError if minDropPct is not finite or is negative. Do not mutate the inputs.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/C07.mjs`; score = passed / total.

## C08 — JWT claim authorization (TypeScript) (`code`/ts)

**Prompt**

````text
Implement in TypeScript (the token signature has already been verified; you only check claims):

  authorize(claims: unknown, nowSec: number, cfg: { issuer: string; audience: string; leewaySec: number }): { status: 200 | 401 | 403; tier?: "admin" | "staff" | "viewer" }

Return { status: 401 } if any of these fail, checked in this order:
1. claims is a non-null, non-array object.
2. claims.iss === cfg.issuer (exact string match).
3. claims.aud is a string equal to cfg.audience, or an array that includes it.
4. claims.exp is a finite number and nowSec - leewaySec < exp.
5. If claims.nbf is present: it is a number and nowSec + leewaySec >= nbf.

Roles = strings in claims.realm_access.roles plus strings in claims.resource_access[cfg.audience].roles (either may be missing). Roles under other resource_access clients are ignored. Tier precedence: "admin" > "staff" > "viewer". Return { status: 200, tier } for the highest tier present, or { status: 403 } if none of the three roles is present.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/C08.mjs`; score = passed / total.

## C09 — Relay bank with interlocks over MCP23017 (C++) (`code`/cpp)

**Prompt**

````text
Write header-only C++17. Define this interface exactly as given (the tests subclass it):

  struct I2CBus {
    virtual ~I2CBus() = default;
    virtual bool writeReg(uint8_t addr, uint8_t reg, uint8_t value) = 0;  // false = I2C error
  };

Then implement class RelayBank controlling 32 relays through two MCP23017 expanders:
- Relay bits 0-7 = expander 0x20 OLATA (register 0x14); bits 8-15 = 0x20 OLATB (0x15); bits 16-23 = 0x21 OLATA (0x14); bits 24-31 = 0x21 OLATB (0x15). IODIRA = 0x00, IODIRB = 0x01.
- RelayBank(I2CBus& bus, std::vector<std::pair<int,int>> forbidden): forbidden pairs of bits that must never be on together. Throw std::invalid_argument if a pair has a bit outside 0-31 or both bits equal.
- bool begin(): for expander 0x20 then 0x21, write in this order: OLATA = 0, OLATB = 0, IODIRA = 0x00, IODIRB = 0x00 (outputs latched off before they are enabled). Stop and return false at the first failed write. On success the mask is 0 and it returns true.
- bool setMask(uint32_t mask): return false without writing if begin() has not succeeded, or if mask contains both bits of any forbidden pair (current mask unchanged). Otherwise write ONLY the bytes that differ from the current mask, in byte order 0, 1, 2, 3. If any write fails: fail-safe by writing 0 to all four OLAT registers in byte order 0-3 (attempt all four even if some fail), set the mask to 0 and return false. On success store the mask and return true.
- uint32_t mask() const.

Return the complete implementation in a single ```cpp code block as header-only C++17 (include every standard header you use). Do not write main() or tests.
````

**Grading**

- Hidden tests: `suite/tests/C09.cpp`; score = passed / total.

## C10 — Non-blocking intermittent fault timer (C++) (`code`/cpp)

**Prompt**

````text
Write header-only C++17 for a millis()-style intermittent fault generator (no delay(), no blocking, time is passed in):

  enum class FaultState { IDLE, ACTIVE };
  class IntermittentFault {
   public:
    IntermittentFault(uint32_t minMs, uint32_t maxMs, std::function<uint32_t(uint32_t lo, uint32_t hi)> rand);
    void start(uint32_t now);
    void stop();
    void update(uint32_t now);
    bool output() const;
    FaultState state() const;
  };

Behaviour:
- Constructor throws std::invalid_argument if minMs == 0 or minMs > maxMs. Initial state IDLE, output false.
- Each new interval = rand(minMs, maxMs), clamped into [minMs, maxMs] if rand returns something outside it.
- start(now): ignored if already ACTIVE. Otherwise state ACTIVE, output true, interval start = now, draw an interval.
- update(now): only when ACTIVE. If (uint32_t)(now - intervalStart) >= interval: toggle output, advance intervalStart by interval (intervalStart += interval, NOT = now, so there is no drift), draw a new interval. At most one toggle per update call. Must work across uint32_t wrap-around.
- stop(): state IDLE and output false immediately.

Return the complete implementation in a single ```cpp code block as header-only C++17 (include every standard header you use). Do not write main() or tests.
````

**Grading**

- Hidden tests: `suite/tests/C10.cpp`; score = passed / total.

## C11 — Notification retry and duration formatting (Python) (`code`/python)

**Prompt**

````text
Implement in Python:

1. send_with_retry(send, message, retries=3, base_delay=0.5, sleep=time.sleep) -> bool
   Calls send(message). An attempt succeeds only if send returns exactly True (`is True`); returning anything else or raising any Exception is a failure. Make at most retries + 1 attempts. Between attempts (not after the last) call sleep(base_delay * 2 ** k) for k = 0, 1, 2, .... Return True on success, False after the final failure. Never raise because of send. Raise ValueError (before calling send) if retries < 0.

2. format_duration(ms: int) -> str
   Raise TypeError if ms is not an int (bool is not accepted), ValueError if negative.
   - ms < 1000: "{ms}ms" (e.g. "999ms")
   - ms < 60000: seconds with one decimal, TRUNCATED: 12399 -> "12.3s", 1000 -> "1.0s"
   - ms < 3600000: "{m}m {ss}s" with whole seconds truncated and ss zero-padded: 754999 -> "12m 34s"
   - otherwise: "{h}h {mm}m {ss}s": 3723000 -> "1h 02m 03s" (hours are not capped: 90061000 -> "25h 01m 01s")

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/C11.py`; score = passed / total.

## C12 — Rocket part validation (Python) (`code`/python)

**Prompt**

````text
Implement in Python:

  validate_rocket(parts: list[dict]) -> dict

Each part: {"id": str, "kind": "capsule"|"tank"|"engine"|"fin", "x": int, "y": int, "w": int, "h": int, "mass": float, "thrust": float}. A part covers the rectangle [x, x + w) × [y, y + h); y increases downward.

Return {"connected", "center_of_mass", "total_thrust", "twr", "can_lift_off", "errors"}:
- Empty list: {"connected": False, "center_of_mass": None, "total_thrust": 0.0, "twr": None, "can_lift_off": False, "errors": ["EMPTY"]}.
- If any part has w <= 0, h <= 0, mass < 0 or thrust < 0: errors = sorted "INVALID:{id}" entries only; connected False; center_of_mass, total_thrust and twr None; can_lift_off False.
- Otherwise:
  - Two parts are joined if their rectangles overlap with positive area, or share an edge segment of positive length. Touching only at a corner does NOT join.
  - "OVERLAP:{a}:{b}" for every pair overlapping with positive area (a < b by string order).
  - "DETACHED:{id}" for every part not joined (directly or through other parts) to the FIRST part in the list.
  - "NO_ENGINE" if no part has kind "engine".
  - errors sorted ascending (plain string order).
  - connected: every part is joined to the first part.
  - center_of_mass: [x, y] mass-weighted average of rectangle centres (x + w/2, y + h/2); None if total mass is 0.
  - total_thrust: float sum of thrust. twr = total_thrust / (total_mass × 9.81); None if total mass is 0.
  - can_lift_off: connected and no OVERLAP errors and twr is not None and twr > 1.

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/C12.py`; score = passed / total.

## C13 — Safe formula evaluator (TypeScript) (`code`/ts)

**Prompt**

````text
Implement in TypeScript, without eval/Function or any parser library:

  evaluate(expr: string, vars: Record<string, number>): number

Evaluates a pricing/engineering formula.

Lexical rules:
- Whitespace is ignored between tokens.
- Numbers: digits with an optional fraction ("12", "12.5") or a leading-dot fraction (".5"). Something like "1..2" is a SyntaxError.
- Identifiers: [A-Za-z_][A-Za-z0-9_]*.
- Operators: + - * / ^ ( ) and the comma. Any other character is a SyntaxError.

Grammar, from loosest to tightest binding:
1. Binary + and -, left-associative.
2. Binary * and /, left-associative.
3. Unary + and - (prefix, may repeat: "--3" is 3).
4. ^ (power), right-associative. Unary minus binds LOOSER than ^, so "-2 ^ 2" is -4. The right operand of ^ may itself start with a unary sign: "2 ^ -1" is 0.5.
5. Atoms: a number, a variable, a parenthesised expression, or a function call name(arg, arg, ...).

Functions:

| Function | Arguments | Result |
|---|---|---|
| min(...) | 1 or more | Smallest argument |
| max(...) | 1 or more | Largest argument |
| abs(x) | exactly 1 | Absolute value |
| clamp(x, lo, hi) | exactly 3 | min(max(x, lo), hi) |
| round(x) or round(x, d) | 1 or 2 | sign(x) × Math.round(abs(x) × 10^d) / 10^d, with d defaulting to 0 |

Note that round therefore rounds halves away from zero.

Errors (throw the built-in error class named):
- SyntaxError for any malformed input. This includes an empty string, a dangling operator, unbalanced parentheses, two operands in a row such as "2 3", an empty argument as in "min(1,)", and stray commas.
- ReferenceError for a variable that is not an OWN property of `vars`, or an unknown function name. Inherited names such as "toString" or "constructor" are unknown.
- TypeError for a wrong number of arguments to a known function, including zero arguments to min/max.
- RangeError when any operation or function produces a non-finite number. Examples: division by zero, overflow to Infinity, or NaN.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/C13.mjs`; score = passed / total.

## C14 — OBD-II ISO-TP response decoder (Python) (`code`/python)

**Prompt**

````text
Implement in Python:

  decode_obd(frames: list[str]) -> dict

Each frame is a string of hex fields separated by spaces: a CAN ID, then 8 data bytes, e.g. "7E8 06 41 0C 1A F8 0D 32 00". Hex may be upper or lower case. Process frames in order.

- Only IDs 0x7E8–0x7EF are ECU responses; ignore every other ID. Output ECU keys as uppercase 3-digit hex ("7E8").
- ISO-TP framing, using the high nibble of data byte 0:
  - 0 = Single Frame: payload length = low nibble; payload = the next `length` bytes.
  - 1 = First Frame: total length = (low nibble << 8) | byte 1; the first 6 payload bytes are bytes 2–7.
  - 2 = Consecutive Frame: low nibble is a sequence number. The first CF after an FF must be 1, then 2, 3, … 15, 0, 1 … (mod 16). Each CF carries 7 payload bytes (bytes 1–7). Once at least `total length` bytes are collected, truncate to exactly that length and decode.
  - 3 = Flow Control: ignore.
- Errors are strings appended to an `errors` list in the order they occur:
  - "SEQUENCE_ERROR:<ecu>": a CF arrives with the wrong sequence number, or with no multi-frame message in progress for that ECU. Discard that ECU's in-progress message, if any.
  - "INCOMPLETE:<ecu>": an SF or FF arrives for an ECU that still has an unfinished multi-frame message (discard the unfinished one, then process the new frame normally), or the frames run out while a message is unfinished. Report end-of-input ones in the order those messages were started.
- Decoding a completed payload:
  - Ignore it unless payload[0] == 0x41 (mode 01 positive response).
  - Then read repeated (PID, data bytes) pairs until the payload ends.

  | PID | Bytes | Output key | Formula |
  |---|---|---|---|
  | 0x05 | 1 | coolant_c | A − 40 |
  | 0x0C | 2 | rpm | (256A + B) / 4 as a float |
  | 0x0D | 1 | speed_kph | A |
  | 0x11 | 1 | throttle_pct | round(A × 100 / 255, 2) |
  | 0x2F | 1 | fuel_pct | round(A × 100 / 255, 2) |
  | 0x46 | 1 | ambient_c | A − 40 |

  - An unknown PID appends "UNKNOWN_PID:<ecu>:<PID as 2 uppercase hex digits>" and stops decoding the rest of that payload. Values decoded before it are kept.
  - A later value for the same ECU and key overwrites an earlier one.

Return {"ecus": {ecu: {key: value, ...}, ...}, "errors": [...]}. Only ECUs that produced at least one value appear in "ecus".

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/C14.py`; score = passed / total.

## C15 — Service-bay scheduler simulation (Python) (`code`/python)

**Prompt**

````text
Implement in Python:

  schedule(jobs: list[dict], bays: list[dict]) -> dict

Inputs:
- Each job is {"id": str, "hours": int > 0, "priority": int, "release": int >= 0, "needs": str}.
- Each bay is {"id": str, "caps": list[str]}. A bay can run a job only if job["needs"] is in that bay's caps.

Simulate integer time with an event-driven loop starting at t = 0:
- At each decision time t, visit the bays in ascending id order. If a bay is free at t (it has no job, or its job ended at or before t), give it the best waiting job it can run.
  - A job is waiting if it has been released (release <= t) and not started yet.
  - "Best" means highest priority first, then earliest release, then smallest id.
  - Each assignment removes the job before the next bay is considered.
- Then advance t to the next time something can change: the earliest future bay-free time or job release time. Stop when no jobs remain or no such time exists.
- Jobs whose `needs` no bay offers at all are "unschedulable". Never schedule them.

Return:
- "assignments": a list of {"id", "bay", "start", "end"} sorted by start, then bay id.
- "makespan": the latest end, or 0 if nothing ran.
- "unschedulable": a sorted list of job ids.
- "utilization": {bay_id: busy_hours / makespan × 100 rounded to 1 decimal} for every bay, or 0.0 for every bay when the makespan is 0.

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/C15.py`; score = passed / total.

## C16 — Fixed-point PID controller (C++) (`code`/cpp)

**Prompt**

````text
Implement a header-only C++17 class for a microcontroller (no floating point anywhere):

  class PidQ8 {
   public:
    PidQ8(int32_t kp, int32_t ki, int32_t kd, int32_t outMin, int32_t outMax);
    int32_t step(int32_t setpoint, int32_t measured);
    void reset();
    int64_t integral() const;
  };

Gains are Q8 fixed point: 256 means 1.0.

The constructor throws std::invalid_argument if outMin > outMax.

step() does the following:
- e = setpoint − measured, computed in 64-bit.
- P = floorDiv(kp × e, 256).
- integral = clamp(integral + floorDiv(ki × e, 256), outMin, outMax). This is anti-windup.
- D = floorDiv(kd × (e − previous e), 256). D is 0 on the first step after construction or reset().
- Remember e as the previous error.
- Return clamp(P + integral + D, outMin, outMax).

Rules for the arithmetic:
- floorDiv rounds toward negative infinity: floorDiv(−7×100, 256) = −3.
- All products and sums are 64-bit, so they must not overflow when the inputs span the full int32 range.

reset() zeroes the integral and the previous error and makes the next D zero.

integral() returns the current integral accumulator.

Return the complete implementation in a single ```cpp code block as header-only C++17 (include every standard header you use). Do not write main() or tests.
````

**Grading**

- Hidden tests: `suite/tests/C16.cpp`; score = passed / total.

## C17 — Spreadsheet engine with cycles (Python) (`code`/python)

**Prompt**

````text
Implement in Python, without eval/exec:

  evaluate_sheet(cells: dict[str, str]) -> dict

`cells` maps cell names ("A1", "AB12") to raw text. Return a dict with exactly the same keys and the computed values. Numbers are returned as int or float, text as str, booleans as bool, and errors as one of the strings "#DIV/0!", "#VALUE!", "#NAME?", "#CYCLE!".

Raw text:
- Text starting with "=" is a formula. All formulas given are syntactically valid.
- "" is a blank cell; its returned value is "".
- Text that fully matches -?(\d+(\.\d*)?|\.\d+) is a number. Anything else is text, for example "1,200".

Formula syntax (spaces between tokens are ignored), from loosest to tightest binding:
1. Comparisons: = <> < > <= >=, left-associative.
2. & (joins text), left-associative.
3. Binary + and -, left-associative.
4. * and /, left-associative.
5. Unary minus, which may repeat.
6. ^ (power), right-associative. -2^2 is -4. The right side may start with a minus: 2^-2 is 0.25.
7. Unsigned numbers, "text" in double quotes (no escapes), cell references, parentheses, and calls NAME(arg, ...).

References are uppercase and columns can have several letters (…, Z, AA, AB, …). A range such as A1:B3 appears only as a function argument, and its two corners can be given in any order. Function names are case-insensitive.

Values:
- A reference to a blank cell or to a cell that is not in `cells` gives a blank. A blank counts as 0 in arithmetic and as "" with &. In comparisons it equals both 0 and "": it takes the type of the other side, and two blanks are equal. If a whole formula evaluates to a blank, its value is 0.
- In arithmetic (+ - * / ^ and unary minus), TRUE counts as 1, FALSE as 0, and any text gives #VALUE!, even text that looks like a number.
- & writes whole numbers without decimals (3, not 3.0), other numbers as Python's repr() of the float, and booleans as TRUE or FALSE.
- Comparisons give a boolean. Text is compared case-insensitively. Booleans count as 1 and 0. Between text and a non-text value, = is false, <> is true, and the four ordering comparisons give #VALUE!.
- x/0 gives #DIV/0!. 0 to a negative power gives #DIV/0!. A negative base with a fractional exponent gives #VALUE!. 0^0 is 1.

Functions:
- IF(cond, a) and IF(cond, a, b): cond is converted as in arithmetic; nonzero means true. Only the chosen branch is evaluated. A missing b gives FALSE.
- IFERROR(x, y): x, unless x is an error, in which case y.
- SUM, AVERAGE, MIN, MAX, COUNT take any number of arguments.
  - From a range, only cells whose value is a number are used. Text, blanks and booleans are skipped, but an error in the range is an error of the function.
  - Any other argument, including a single reference, is converted as in arithmetic and is always used. So a blank reference counts as the number 0, and text gives #VALUE!.
  - COUNT gives how many numbers were used. AVERAGE of no numbers gives #DIV/0!. SUM, MIN and MAX of no numbers give 0.
- Any other function name gives #NAME?, without evaluating the arguments.

Errors spread: an operator or function (other than IFERROR and the unchosen branch of IF) that meets an error gives that error. Operands and arguments are evaluated from left to right, and the first error met wins. Range cells are visited row by row, left to right. Both operands of a binary operator are evaluated before either is converted.

Cycles are determined from the text of the formulas, not from what gets evaluated. A formula depends on every cell it mentions anywhere, including cells in ranges, in unchosen IF branches and inside IFERROR. Every cell that depends on itself, directly or through other cells, has the value #CYCLE!, and IFERROR inside such a cell does not change that. A cell that is not on a cycle but refers to one that is just sees an ordinary #CYCLE! error, which spreads (or is caught by IFERROR) by the normal rules.

Chains of 400 dependent cells must work, and cells used many times must not be recomputed exponentially.

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/C17.py`; score = passed / total.

## C18 — Recurring schedule expansion (TypeScript) (`code`/ts)

**Prompt**

````text
Implement in TypeScript:

  interface Rule {
    start: string;                              // "YYYY-MM-DD"
    freq: "DAILY" | "WEEKLY" | "MONTHLY";
    interval?: number;                          // default 1
    count?: number;
    until?: string;                             // "YYYY-MM-DD"
    byDay?: string[];                           // "MO", "TU", "WE", "TH", "FR", "SA", "SU", or with an ordinal: "1MO", "-1FR"
    byMonthDay?: number[];                      // 1..31 or -1..-31 (-1 is the last day of the month)
    exclude?: string[];                         // "YYYY-MM-DD"
    shift?: "NONE" | "NEXT_WORKDAY";            // default "NONE"
    holidays?: string[];                        // "YYYY-MM-DD"
  }
  expandRule(rule: Rule, from: string, to: string): string[]

The result must not depend on the machine's time zone, and `rule` must not be modified.

Step 1, periods. A period is a day, a week (Monday to Sunday) or a calendar month, according to freq. The period containing `start` is used, then every interval-th period after it.

Step 2, dates in each used period:
- DAILY: the day itself. If byDay is given, only when its weekday is listed.
- WEEKLY: the weekdays in byDay, or the weekday of `start` if byDay is absent.
- MONTHLY with byDay: "MO" means every Monday of the month, "2MO" the second Monday, "-1FR" the last Friday. An ordinal that does not exist in that month is skipped.
- MONTHLY with byMonthDay: those days of the month. Days that do not exist in that month are skipped.
- MONTHLY with neither: the day-of-month of `start`; months without that day are skipped.
- A date produced twice within a period counts once. Dates before `start` are dropped. `start` itself is an occurrence only if the rule produces it.

Step 3, limits. In date order, keep at most `count` dates, or the dates up to and including `until`. Counting always begins at `start`, whatever `from` is.

Step 4, exclusions. Remove dates listed in `exclude`. They have already used up part of `count`.

Step 5, shift. With "NEXT_WORKDAY", a date that falls on a Saturday, a Sunday or a date in `holidays` moves forward to the first day that is none of these. Steps 3 and 4 look only at the dates before shifting.

Step 6, window. Return the dates (after shifting) that lie between `from` and `to`, both inclusive, sorted and without duplicates, as "YYYY-MM-DD". The function must also finish when a rule has no end or never produces a date.

Throw RangeError if:
- interval is not an integer >= 1, or count is given and is not an integer >= 1;
- both count and until are given, or both byDay and byMonthDay are given;
- byMonthDay is given and freq is not MONTHLY;
- a byDay entry is malformed, has an ordinal outside 1..5 and -5..-1, or has an ordinal while freq is not MONTHLY.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/C18.mjs`; score = passed / total.

## C19 — Aligned memory pool with resize (C++) (`code`/cpp)

**Prompt**

````text
Implement a header-only C++17 class that manages offsets inside a pool of `capacity` bytes. It only does the bookkeeping; there is no real memory behind it.

  class Pool {
   public:
    explicit Pool(int64_t capacity);
    int64_t alloc(int64_t n, int64_t align = 1);
    bool release(int64_t offset);
    int64_t resize(int64_t offset, int64_t n);
    int64_t freeBytes() const;
    int64_t largestFree() const;
    int64_t freeBlocks() const;
  };

Definitions:
- A "gap" is a maximal run of free bytes. Neighbouring free bytes always belong to the same gap.
- A block of n bytes with alignment a "fits" in a gap if there is an offset x that is a multiple of a, with x >= the gap's start and x + n <= the gap's end. When a block is placed in a gap it goes to the LOWEST such x. Bytes skipped before x, and bytes left after the block, stay free and usable.

The constructor throws std::invalid_argument if capacity <= 0.

alloc(n, align):
- Throws std::invalid_argument if align is not a positive power of two.
- Returns -1 if n <= 0.
- Among the gaps in which the block fits, choose the one with the smallest total size (best fit). On a tie choose the lowest offset. Place the block there and return its offset, or return -1 if it fits nowhere.
- The pool remembers each block's alignment.

release(offset): frees the live block that starts exactly at `offset` and returns true. Returns false if there is none.

resize(offset, n): changes the size of the live block starting exactly at `offset`, keeping its alignment. Returns the block's new offset. Apply the first rule that matches:
1. There is no such block: return -1.
2. n <= 0: release the block and return -1.
3. The block can have n bytes without moving, i.e. it shrinks, stays the same, or grows into free bytes directly after it: do that and return `offset`.
4. Take the single region made of the block's own bytes plus the gaps directly before and after it. If n bytes with the block's alignment fit in that region, move the block to the lowest fitting offset in it. (It may overlap its old position.)
5. Otherwise look for a place exactly as alloc(n, alignment) would while the old block is still occupied. If there is one, move the block there and free the old bytes.
6. Otherwise return -1 and change nothing. The old block stays live.

freeBytes(), largestFree() and freeBlocks() return the total number of free bytes, the size of the largest gap (0 if none), and the number of gaps.

Speed matters. The hidden tests do hundreds of thousands of operations with align = 1 while about 100,000 gaps exist, within a few seconds. So every operation with align = 1, and all three query functions, must take at most logarithmic time in the number of gaps and blocks.

Return the complete implementation in a single ```cpp code block as header-only C++17 (include every standard header you use). Do not write main() or tests.
````

**Grading**

- Hidden tests: `suite/tests/C19.cpp`; score = passed / total.

## C20 — Last-in first-out stock costing (SQL) (`code`/sql)

**Prompt**

````text
SQLite 3.40 tables:

  receipts(id INTEGER PRIMARY KEY, sku TEXT NOT NULL, day INTEGER NOT NULL, qty INTEGER NOT NULL, unit_cents INTEGER NOT NULL)
  sales(id INTEGER PRIMARY KEY, sku TEXT NOT NULL, day INTEGER NOT NULL, qty INTEGER NOT NULL)

All quantities are positive, and the tables hold at most a few dozen rows. Window functions, recursive CTEs and SQLite's JSON functions are all available. Write one query that costs every sale using last-in, first-out stock:

- Each sku is independent. Its sales are processed in order of day, then id.
- A sale can use only stock from receipts of the same sku whose day is on or before the sale's day (the same day counts, whatever the ids are).
- A sale uses up the newest remaining stock first: among those receipts, the latest day first, and on the same day the highest id first. What it takes is gone for all later sales; what is left stays available.
- If there is not enough stock, the sale takes what there is. The missing quantity is lost: it is NOT back-ordered, and it does not use up later receipts.

Return one row for every sale, ordered by sale id, with exactly these columns:
- sale_id
- filled_qty: the quantity actually taken from stock (0 if none)
- cost_cents: the sum of quantity taken × unit_cents over the receipts used (0 if none)

Return only the query in a single ```sql code block. It must be one SQLite SELECT (or WITH ... SELECT) statement.
````

**Grading**

- Hidden tests: `suite/tests/C20.py`; score = passed / total.

---

# D. Software: find the bug

## D01 — Async loop that never waits (JavaScript) (`code`/js)

**Prompt**

````text
This JavaScript sometimes reports 0 updates, overwhelms the vendor with parallel requests, and saves prices that did not really change:

```js
export async function updateAll(listings, { fetchPage, parsePrice, savePrice }) {
  let updated = 0;
  listings.forEach(async (l) => {
    const html = await fetchPage(l.url);
    const price = parsePrice(html);
    if (price != l.lastPriceCents / 100) {
      await savePrice(l.id, price);
      updated++;
    }
  });
  return updated;
}
```

Fix it. Required behaviour of the corrected `updateAll(listings, { fetchPage, parsePrice, savePrice })`:
- Each listing is { id, url, lastPriceCents }. parsePrice returns a price in dollars, or null/NaN/Infinity when parsing fails.
- At most 2 listings are in progress at any moment, and 2 are used when there is enough work.
- Skip prices that are not finite numbers.
- Convert to integer cents with Math.round(price × 100); save and count only when cents !== lastPriceCents; call savePrice(id, cents).
- If fetching or saving one listing throws, skip that listing and continue with the rest.
- Resolve with the number of saved updates only after all work (including saves) has finished.

Return the complete implementation in a single ```js code block (ES module). Export the required names with `export`. No tests or example usage in that block.
````

**Grading**

- Hidden tests: `suite/tests/D01.mjs`; score = passed / total.

## D02 — Quantity price breaks (Python) (`code`/python)

**Prompt**

````text
This Python function crashes for qty = 1, gives the wrong break at exact quantities, and rounds money with floats:

```python
BREAKS = [(1, 0.00), (10, 0.05), (50, 0.10), (100, 0.15)]  # (minimum qty, discount)

def unit_price(list_price, qty):
    for min_qty, disc in BREAKS:
        if qty > min_qty:
            d = disc
    return round(list_price * (1 - d), 2)
```

Fix it. Required behaviour of unit_price(list_price, qty) -> decimal.Decimal:
- list_price is a string like "12.35" or a Decimal; compute with Decimal.
- The discount is that of the highest break whose minimum quantity is <= qty (so qty 10 gets 5 %, qty 9 gets 0 %).
- Return list_price × (1 - discount) quantized to 0.01 with ROUND_HALF_UP.
- Raise ValueError if qty < 1 or list_price < 0.

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/D02.py`; score = passed / total.

## D03 — Projectile update that skips and mutates (TypeScript) (`code`/ts)

**Prompt**

````text
This TypeScript update step sometimes leaves grounded projectiles alive, corrupts the caller's data, and explodes after a long frame pause:

```ts
export type P = { id: string; x: number; y: number; vx: number; vy: number };
export function updateProjectiles(ps: P[], dt: number, groundY: number): P[] {
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i];
    p.vy -= 9.81 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.y <= groundY) ps.splice(i, 1);
  }
  return ps;
}
```

Fix it. Required behaviour:
- Clamp dt into [0, 0.05] (a negative or non-finite dt acts as 0).
- Keep the same integration order: vy -= 9.81 × dt first, then x += vx × dt and y += vy × dt using the new vy.
- Remove every projectile whose new y <= groundY; never skip elements.
- Do not mutate the input array or its objects; return a new array of new objects, in the original order.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/D03.mjs`; score = passed / total.

## D04 — Timer rollover and counter overflow (C++) (`code`/cpp)

**Prompt**

````text
This Arduino-style C++ misbehaves after millis() wraps at 2^32, drifts over time, and overflows on fast signals:

```cpp
#include <cstdint>
bool intervalDue(uint32_t now, uint32_t& start, uint32_t interval) {
  if (now > start + interval) { start = now; return true; }
  return false;
}
uint32_t hzFromCount(uint32_t count, uint32_t elapsedMs) {
  return count * 1000 / elapsedMs;
}
```

Fix both functions (header-only; mark them `inline`). Required behaviour:
- intervalDue: true when at least `interval` ms have elapsed, computed rollover-safe as (uint32_t)(now - start) >= interval. When due, advance start by exactly interval (start += interval) to prevent drift.
- hzFromCount: return 0 if elapsedMs == 0. Otherwise count × 1000 / elapsedMs computed in 64-bit, rounded half up to the nearest integer, saturated at 4294967295.

Return the complete implementation in a single ```cpp code block as header-only C++17 (include every standard header you use). Do not write main() or tests.
````

**Grading**

- Hidden tests: `suite/tests/D04.cpp`; score = passed / total.

## D05 — Out-of-order search responses (TypeScript) (`code`/ts)

**Prompt**

````text
In this TypeScript search helper, a slow response for an old query can overwrite newer results; special characters break the URL; an empty box still searches; and a failed request rejects:

```ts
export function makeSearch(fetchJson: (url: string) => Promise<string[]>) {
  let results: string[] = [];
  return {
    async search(q: string) {
      const r = await fetchJson(`/api/search?q=${q}`);
      results = r;
      return results;
    },
    getResults() { return results; },
  };
}
```

Fix it. Required behaviour:
- Trim the query. If it is empty: set results to [], do not call fetchJson, resolve with [].
- Otherwise call fetchJson("/api/search?q=" + encodeURIComponent(trimmedQuery)).
- Only the most recent search() call (including an empty-query call) may change results. A call that has been superseded resolves to null and changes nothing.
- If fetchJson rejects, leave results unchanged and resolve to null (never reject).
- When a response is applied, resolve with the new results array.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/D05.mjs`; score = passed / total.

## D06 — Writer GP% averaging bug (Python) (`code`/python)

**Prompt**

````text
This Python function reports the wrong GP% for a service writer and crashes on some inputs:

```python
def writer_gp_pct(lines):
    pcts = [(l["retail"] - l["cost"]) / l["retail"] * 100 for l in lines]
    return round(sum(pcts) / len(pcts), 2)
```

Each line is {"cost": float, "retail": float (unit price), "qty": int}. Fix it so it returns the revenue-weighted GP%:
  sum((retail - cost) × qty) / sum(retail × qty) × 100, rounded with round(x, 2)
- Exclude lines with retail <= 0 or qty <= 0.
- Return None if no lines remain.
- Negative GP is allowed.

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/D06.py`; score = passed / total.

## D07 — Shift hours across DST (Python) (`code`/python)

**Prompt**

````text
Our timeclock reports technicians as working 8 hours across the DST change. It returns 0 for a 47-hour road-call shift and accepts clock-outs before clock-ins:

```python
from datetime import datetime
FMT = "%Y-%m-%d %H:%M"
def shift_hours(clock_in, clock_out):
    a = datetime.strptime(clock_in, FMT)
    b = datetime.strptime(clock_out, FMT)
    h = (b - a).seconds / 3600
    return round(h, 2)
```

Fix it. Required behaviour of `shift_hours(clock_in, clock_out)`:
- Both inputs are wall-clock local times in America/Chicago, formatted "YYYY-MM-DD HH:MM". Use zoneinfo.
- Return the real elapsed hours, rounded to 2 decimals, and correct across DST changes and multiple days.
- An ambiguous local time (during the fall-back hour) means its FIRST occurrence, i.e. fold=0, daylight time.
- A local time that does not exist (inside the spring-forward gap) raises ValueError.
- If clock_out is not strictly after clock_in, raise ValueError.

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/D07.py`; score = passed / total.

## D08 — Splitting a payment by weight (TypeScript) (`code`/ts)

**Prompt**

````text
This TypeScript function splits a payment across invoice lines in proportion to weights. The parts often don't add up to the total, and it accepts garbage input:

```ts
export function allocate(totalCents: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map(w => Math.round((totalCents * w) / sum));
}
```

Fix it. Required behaviour:
- totalCents must be a safe integer (it may be negative or zero), else RangeError.
- weights must be a non-empty array of finite numbers >= 0 with a positive sum, else RangeError.
- Use the largest-remainder method on |totalCents|:
  - Each part starts as floor(|total| × w / sum).
  - The leftover cents go one each to the parts with the largest fractional remainders. Ties go to the lower index.
- For a negative total, negate every part. Never return -0.
- The parts must always sum exactly to totalCents.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/D08.mjs`; score = passed / total.

## D09 — Moving-average filter (C++) (`code`/cpp)

**Prompt**

````text
This header-only C++ moving-average filter for 16-bit ADC readings has several bugs. Its averages drift upward forever, it overflows with real sensor values, it crashes when asked for an average before any sample, it truncates instead of rounding, and clear() doesn't fully reset it:

```cpp
#pragma once
#include <cstdint>
template <int N>
class MovingAvg {
 public:
  int16_t push(int16_t x) {
    sum_ += x;
    buf_[idx_] = x;
    idx_ = (idx_ + 1) % N;
    if (count_ < N) count_++;
    return sum_ / count_;
  }
  int16_t avg() const { return sum_ / count_; }
  int size() const { return count_; }
  void clear() { idx_ = 0; count_ = 0; }
 private:
  int16_t buf_[N] = {};
  int16_t sum_ = 0;
  int idx_ = 0, count_ = 0;
};
```

Fix it, keeping the same interface. Required behaviour:
- The window holds the last N samples; when full, the oldest sample leaves the sum.
- The sum must not overflow for any int16 inputs.
- push() returns the new average.
- avg() is the mean of the samples currently in the window, rounded half away from zero (1.5 → 2, −1.5 → −2), and 0 when empty.
- size() is the number of samples in the window.
- clear() empties the filter completely.

Return the complete implementation in a single ```cpp code block as header-only C++17 (include every standard header you use). Do not write main() or tests.
````

**Grading**

- Hidden tests: `suite/tests/D09.cpp`; score = passed / total.

## D10 — Async cache with races (TypeScript) (`code`/ts)

**Prompt**

````text
This TypeScript cache sits in front of a slow parts-pricing service. In production it serves stale prices after an invalidation, caches failures, and evicts the wrong entries:

```ts
type Opts<V> = { ttlMs: number; staleMs: number; max: number; now: () => number; load: (key: string) => Promise<V> };
export function makeCache<V>({ ttlMs, staleMs, max, now, load }: Opts<V>) {
  const entries = new Map<string, { promise: Promise<V>; at: number }>();
  return {
    get(key: string): Promise<V> {
      const hit = entries.get(key);
      if (hit && now() - hit.at <= ttlMs + staleMs) {
        if (now() - hit.at > ttlMs) entries.set(key, { promise: load(key), at: now() });
        return hit.promise;
      }
      const promise = load(key);
      entries.set(key, { promise, at: now() });
      if (entries.size > max) entries.delete(entries.keys().next().value as string);
      return promise;
    },
    invalidate(key: string) { entries.delete(key); },
    size: () => entries.size,
  };
}
```

Fix it, keeping the same interface. Required behaviour:
- A value is stored at the moment its load finishes, not when the load starts. Its age is now() minus that time. Reading it does not change its age. Any value can be stored, including undefined, null, 0 and "".
  - It is fresh while its age is LESS than ttlMs.
  - It is stale from then on, while its age is LESS than ttlMs + staleMs.
  - After that it is dead, which is the same as not stored.
- get(key) with a fresh value resolves to that value and loads nothing.
- get(key) with a stale value resolves to the stale value without waiting for any load. If no load is in progress for that key, it also starts one in the background.
  - When a background load succeeds, its result is stored in place of the old value.
  - When it fails, or load throws synchronously, the stale value stays as it was, the next get may start another load, and the failure must not surface as an unhandled promise rejection.
- get(key) with no fresh or stale value joins the load already in progress for that key (including a background one), or starts one if there is none.
  - If that load fails, every caller waiting on it gets the rejection, nothing is stored, and the next get(key) starts a new load. If load throws synchronously, get still returns a promise that rejects with that error.
- Whenever a load is started, load must be called before get returns or in a microtask right after.
- invalidate(key) forgets the stored value and also detaches a load in progress. Callers already waiting on the detached load still get its result or error, but that result is never stored. A get after the invalidate starts a new load of its own. When the detached load finishes, before or after the new one, it must not affect the new load or its stored value.
- At most `max` values are stored (max >= 1). When a value is stored, dead values are removed first. If there are then more than `max`, the least recently used ones are removed. A value is "used" when it is stored and each time get returns it, fresh or stale. Loads in progress are not stored values: they neither count nor cause removals until they finish.
- size() is the number of stored values that are fresh or stale.

Return the complete implementation in a single ```ts code block. Export the required names with `export`. No imports, no tests, no example usage in that block. Use standard TypeScript only.
````

**Grading**

- Hidden tests: `suite/tests/D10.mjs`; score = passed / total.

## D11 — Streaming CSV parser (Python) (`code`/python)

**Prompt**

````text
This Python class parses CSV that arrives in chunks of arbitrary size. It works when the whole file is fed at once, but rows get corrupted at random when the data comes from a socket:

```python
class CsvFeeder:
    def __init__(self):
        self.rest = ""

    def feed(self, chunk):
        self.rest += chunk
        rows, row, field, quoted, i, start = [], [], "", False, 0, 0
        s = self.rest
        while i < len(s):
            ch = s[i]
            if quoted:
                if ch == '"' and s[i + 1:i + 2] == '"':
                    field += '"'
                    i += 1
                elif ch == '"':
                    quoted = False
                else:
                    field += ch
            elif ch == '"':
                quoted = True
            elif ch == ",":
                row.append(field)
                field = ""
            elif ch in "\r\n":
                if ch == "\r" and s[i + 1:i + 2] == "\n":
                    i += 1
                row.append(field)
                if row != [""]:
                    rows.append(row)
                row, field, start = [], "", i + 1
            else:
                field += ch
            i += 1
        self.rest = s[start:]
        return rows

    def finish(self):
        return self.feed("\n") if self.rest else []
```

Fix it, keeping the same interface. Required behaviour:
- feed(chunk: str) returns the list of rows (each a list of str) completed by this chunk. finish() ends the input and returns the last row if it was not ended by a line break, as a list with one row, or []. The rows obtained overall must be the same however the text is cut into chunks, including empty chunks.
- A row ends at "\n", "\r\n" or a lone "\r". A row is returned as soon as it has ended: a "\r" at the end of a chunk completes the row at once, and if the next character turns out to be "\n" it belongs to the same line break.
- A line with no characters at all is skipped. A line containing only "" (two quotes) is a row with one empty field, and a line containing only a comma is a row with two empty fields.
- A field is quoted only if its very first character is a double quote. Inside it, commas and line breaks are kept exactly as they are, and "" stands for one double quote. In a field that does not start with a quote, double quotes are ordinary characters: 5" pipe stays 5" pipe. Spaces are always kept.
- After the closing quote of a quoted field only a comma, a line break or the end of the input may follow. Anything else raises ValueError.
- If the input ends inside a quoted field, finish() raises ValueError.
- If the very first character of the whole input is a byte order mark ("\ufeff"), it is dropped, and a field can start right after it. Anywhere else it is an ordinary character.
- Calling feed() or finish() after finish() raises ValueError.

Return the complete implementation in a single ```python code block. Python 3.11 standard library only. No tests, no example usage, no `if __name__ == "__main__"` block.
````

**Grading**

- Hidden tests: `suite/tests/D11.py`; score = passed / total.

## D12 — Serial packet decoder that loses sync (C++) (`code`/cpp)

**Prompt**

````text
This header-only C++ class extracts packets from a noisy serial line. After line noise it swallows good packets, and sometimes it hangs waiting forever:

```cpp
#pragma once
#include <cstddef>
#include <cstdint>
#include <vector>
class PacketDecoder {
 public:
  std::vector<std::vector<uint8_t>> feed(const uint8_t* data, size_t n) {
    std::vector<std::vector<uint8_t>> out;
    for (size_t i = 0; i < n; ++i) {
      uint8_t b = data[i];
      if (state_ == 0) {
        if (b == 0xAA) state_ = 1; else ++dropped_;
      } else if (state_ == 1) {
        len_ = (int8_t)b;
        crc_ = update(0, b);
        payload_.clear();
        state_ = 2;
      } else if (state_ == 2) {
        payload_.push_back(b);
        crc_ = update(crc_, b);
        if ((int)payload_.size() == len_) state_ = 3;
      } else {
        if (b == crc_) out.push_back(payload_); else dropped_ += payload_.size();
        state_ = 0;
      }
    }
    return out;
  }
  size_t dropped() const { return dropped_; }
 private:
  static uint8_t update(uint8_t c, uint8_t b) {
    c ^= b;
    for (int k = 0; k < 8; ++k) c = (c & 0x80) ? (c << 1) ^ 0x07 : c << 1;
    return c;
  }
  int state_ = 0, len_ = 0;
  uint8_t crc_ = 0;
  std::vector<uint8_t> payload_;
  size_t dropped_ = 0;
};
```

Fix it, keeping the same interface. Required behaviour:
- A packet is: the start byte 0xAA, a length byte L from 1 to 200, L payload bytes, and one CRC byte. The CRC is CRC-8 with polynomial 0x07, initial value 0, no reflection and no final XOR, computed over the length byte and the payload. The payload can contain any bytes, including 0xAA.
- Decoding works on the byte stream as a whole, from the first undecided byte:
  - If that byte is not 0xAA, it is dropped.
  - If it is 0xAA but the length after it is outside 1..200, or the packet is complete and its CRC is wrong, then ONLY that 0xAA byte is dropped. Decoding continues with the very next byte, so a good packet hidden inside a false one is still found.
  - If it starts a complete packet with a correct CRC, the payload is output and all bytes of the packet are used up.
  - If more bytes are needed to decide, decoding waits for the next feed().
- feed() returns the payloads of all packets that can be decided with the bytes received so far, in order. One feed() can release several packets. The result must not depend on how the stream is cut into feeds.
- dropped() is the total number of bytes dropped so far, counted as soon as each is decided. Bytes still waiting are not counted.
- feed(nullptr, 0) is allowed and returns nothing.

Return the complete implementation in a single ```cpp code block as header-only C++17 (include every standard header you use). Do not write main() or tests.
````

**Grading**

- Hidden tests: `suite/tests/D12.cpp`; score = passed / total.

---

# E. Business math

## E01 — Simple vs. revenue-weighted GP% (`json`)

**Prompt**

````text
A salesperson closed an order with these six product lines (one unit each):

| Line | Cost ($) | Retail ($) |
|---:|---:|---:|
| 1 | 4.10 | 12.99 |
| 2 | 18.50 | 39.95 |
| 3 | 62.00 | 119.00 |
| 4 | 210.00 | 329.00 |
| 5 | 980.00 | 1150.00 |
| 6 | 1.20 | 4.99 |

Line GP% = (retail - cost) / retail × 100. Compute:
- total_retail, total_gp (dollars)
- simple_avg_gp_pct: the plain average of the six line GP% values
- weighted_gp_pct: total_gp / total_retail × 100
- difference_pp: simple_avg_gp_pct - weighted_gp_pct (percentage points)
- higher_metric: SIMPLE | WEIGHTED
- lowest_margin_line: line number with the lowest GP%

Return JSON:
{"total_retail":0,"total_gp":0,"simple_avg_gp_pct":0,"weighted_gp_pct":0,"difference_pp":0,"higher_metric":"...","lowest_margin_line":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- total_retail num 1655.93 ±0.01
- total_gp num 380.13000000000005 ±0.01
- simple_avg_gp_pct num 49.48887658455856 ±0.02
- weighted_gp_pct num 22.95568049374068 ±0.02
- difference_pp num 26.53319609081788 ±0.03
- higher_metric enum 'SIMPLE'
- lowest_margin_line int 5

## E02 — Cost-band contribution and shortfall (`json`)

**Prompt**

````text
Product sales by cost band for one month:

| Band | Retail ($) | GP ($) | Target GP% |
|---|---:|---:|---:|
| B1 | 1842.30 | 1011.75 | 65% |
| B2 | 3120.85 | 1607.90 | 55% |
| B3 | 4410.00 | 1788.40 | 50% |
| B4 | 6985.60 | 2160.15 | 45% |
| B5 | 2210.00 | 598.30 | 38% |

Compute (from unrounded values; report to 2 decimals):
- total_retail, total_gp, overall_gp_pct (= total_gp / total_retail × 100)
- for each band: gp_pct (= GP / retail × 100), contribution_pp (= band GP / total_retail × 100), shortfall (= max(0, target × retail - GP), dollars)
- largest_shortfall_band

Return JSON with bands in table order:
{"total_retail":0,"total_gp":0,"overall_gp_pct":0,"bands":[{"band":"B1","gp_pct":0,"contribution_pp":0,"shortfall":0}],"largest_shortfall_band":"..."}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- total_retail num 18568.75 ±0.01
- total_gp num 7166.500000000001 ±0.01
- overall_gp_pct num 38.5944126556715 ±0.01
- bands[band=B1].gp_pct num 54.91776583618303 ±0.01
- bands[band=B1].contribution_pp num 5.448670481319421 ±0.01
- bands[band=B1].shortfall num 185.74500000000012 ±0.01
- bands[band=B2].gp_pct num 51.521220180399574 ±0.01
- bands[band=B2].contribution_pp num 8.659171995960957 ±0.01
- bands[band=B2].shortfall num 108.56750000000011 ±0.01
- bands[band=B3].gp_pct num 40.55328798185941 ±0.01
- bands[band=B3].contribution_pp num 9.631235274318412 ±0.01
- bands[band=B3].shortfall num 416.5999999999999 ±0.01
- bands[band=B4].gp_pct num 30.922898534127345 ±0.01
- bands[band=B4].contribution_pp num 11.633254796364861 ±0.01
- bands[band=B4].shortfall num 983.3700000000003 ±0.01
- bands[band=B5].gp_pct num 27.07239819004525 ±0.01
- bands[band=B5].contribution_pp num 3.222080107707842 ±0.01
- bands[band=B5].shortfall num 241.5 ±0.01
- largest_shortfall_band enum 'B4' (weight 2)

## E03 — Margin vs. markup (`json`)

**Prompt**

````text
A product costs $62.40. The company's target is a 48 % gross margin (GP / retail). A sales rep instead prices it at cost × 1.48.

Compute (round currency to cents and percentages to 2 decimals only at the end):
- correct_retail: retail price giving exactly 48 % margin
- markup_retail: cost × 1.48
- markup_gp_pct: the actual margin at markup_retail
- profit_lost_per_unit: GP at correct_retail minus GP at markup_retail
- multiplier_for_48pct_margin: the cost multiplier that yields 48 % margin (4 decimals)

Return JSON:
{"correct_retail":0,"markup_retail":0,"markup_gp_pct":0,"profit_lost_per_unit":0,"multiplier_for_48pct_margin":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- correct_retail num 120.0 ±0.01
- markup_retail num 92.352 ±0.01
- markup_gp_pct num 32.432432432432435 ±0.01
- profit_lost_per_unit num 27.647999999999996 ±0.01
- multiplier_for_48pct_margin num 1.923076923076923 ±0.0002

## E04 — Pricing through a customer discount (`json`)

**Prompt**

````text
A product costs $140.00. A contract customer always receives 10 % off the list price. The company needs 45 % gross margin on the discounted (net) price.

Compute (unrounded internally, report to 2 decimals):
- required_net_price: net price giving exactly 45 % margin
- required_list_price: list price that becomes required_net_price after the 10 % discount
- naive_net_price: the net price if the sales rep mistakenly sets the list price equal to required_net_price and then applies the discount
- naive_margin_pct: margin on naive_net_price

Return JSON:
{"required_net_price":0,"required_list_price":0,"naive_net_price":0,"naive_margin_pct":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- required_net_price num 254.54545454545453 ±0.01
- required_list_price num 282.8282828282828 ±0.01
- naive_net_price num 229.0909090909091 ±0.01
- naive_margin_pct num 38.88888888888889 ±0.01

## E05 — Billing efficiency and labor GP (`json`)

**Prompt**

````text
In one week a consultant worked 42.0 hours on fixed-fee client jobs, which are billed at standard hours totalling 51.5 billed hours. Labor revenue for those jobs was $7,210.00. The consultant is paid $34.00 per worked hour (ignore other costs).

Compute:
- efficiency_pct: billed / worked × 100
- effective_rate_per_billed_hour: labor revenue / billed hours
- effective_rate_per_worked_hour: labor revenue / worked hours
- labor_cost
- labor_gp: labor revenue - labor_cost
- labor_gp_pct

Return JSON:
{"efficiency_pct":0,"effective_rate_per_billed_hour":0,"effective_rate_per_worked_hour":0,"labor_cost":0,"labor_gp":0,"labor_gp_pct":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- efficiency_pct num 122.61904761904762 ±0.01
- effective_rate_per_billed_hour num 140.0 ±0.01
- effective_rate_per_worked_hour num 171.66666666666666 ±0.01
- labor_cost num 1428.0 ±0.01
- labor_gp num 5782 ±0.01
- labor_gp_pct num 80.19417475728156 ±0.01

## E06 — Blended GP target (`json`)

**Prompt**

````text
Monthly sales: products $48,000 at 38 % GP; services $52,000 at 72 % GP.

Compute:
- product_gp, service_gp (dollars)
- blended_gp_pct: total GP / total sales × 100
- required_product_gp_pct: the product GP% needed for a 58 % blended GP if both sales figures and the service GP% stay the same
- additional_product_gp_needed: extra product GP dollars needed to reach 58 % blended

Return JSON:
{"product_gp":0,"service_gp":0,"blended_gp_pct":0,"required_product_gp_pct":0,"additional_product_gp_needed":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- product_gp num 18240.0 ±0.01
- service_gp num 37440.0 ±0.01
- blended_gp_pct num 55.68 ±0.01
- required_product_gp_pct num 42.833333333333314 ±0.01
- additional_product_gp_needed num 2319.9999999999927 ±0.01

## E07 — Inventory ledger: FIFO vs moving average (`json`)

**Prompt**

````text
A stocked item's inventory movements, in order:
1. Opening balance: 40 units at $12.50
2. Receive 60 units at $13.10
3. Issue 70 units
4. Receive 50 units at $14.00
5. Issue 45 units
6. Receive 30 units at $12.80
7. Issue 40 units

Compute under two perpetual methods:
- FIFO: fifo_cogs (cost of all issues), fifo_ending_units, fifo_ending_value.
- Moving weighted average (average cost recomputed after each receipt; issues taken at the current average; do not round intermediate values): avg_cogs, avg_ending_value, avg_final_unit_cost.
- cogs_difference = fifo_cogs - avg_cogs.
Report money to 2 decimals (unit cost to 4).

Return JSON:
{"fifo_cogs":0,"fifo_ending_units":0,"fifo_ending_value":0,"avg_cogs":0,"avg_ending_value":0,"avg_final_unit_cost":0,"cogs_difference":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- fifo_cogs num 2050.0 ±0.01
- fifo_ending_units int 25
- fifo_ending_value num 320.0 ±0.01
- avg_cogs num 2039.6009615384617 ±0.01 (weight 2)
- avg_ending_value num 330.39903846153857 ±0.01 (weight 2)
- avg_final_unit_cost num 13.215961538461542 ±0.0001
- cogs_difference num 10.399038461538339 ±0.01

## E08 — Cost-plus pricing matrix with .99 endings (`json`)

**Prompt**

````text
Price products with this matrix (cost ranges are inclusive, in dollars):

| Unit cost | Multiplier |
|---|---:|
| 0.00 - 5.00 | 2.50 |
| 5.01 - 20.00 | 2.00 |
| 20.01 - 75.00 | 1.75 |
| 75.01 - 200.00 | 1.55 |
| 200.01 and up | 1.40 |

unit_retail = the smallest amount ending in .99 that is >= cost × multiplier (e.g. 23.12 -> 23.99, 23.99 -> 23.99, 24.00 -> 24.99).

| Line | Unit cost | Qty |
|---|---:|---:|
| L1 | 3.20 | 4 |
| L2 | 5.00 | 2 |
| L3 | 5.01 | 1 |
| L4 | 19.99 | 3 |
| L5 | 20.00 | 1 |
| L6 | 74.50 | 2 |
| L7 | 75.00 | 1 |
| L8 | 199.99 | 1 |
| L9 | 200.00 | 1 |
| L10 | 412.37 | 1 |

Compute each line's unit_retail, then total_retail and total_cost (unit values × qty), gp_pct = (total_retail - total_cost) / total_retail × 100 (2 decimals), and lowest_gp_line: the line with the lowest unit GP% (ties: lower line number).

Return JSON:
{"lines":[{"line":"L1","unit_retail":0}],"total_retail":0,"total_cost":0,"gp_pct":0,"lowest_gp_line":"..."}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- lines[line=L1].unit_retail num 8.99 ±0.001
- lines[line=L2].unit_retail num 12.99 ±0.001
- lines[line=L3].unit_retail num 10.99 ±0.001
- lines[line=L4].unit_retail num 39.99 ±0.001
- lines[line=L5].unit_retail num 40.99 ±0.001
- lines[line=L6].unit_retail num 130.99 ±0.001
- lines[line=L7].unit_retail num 131.99 ±0.001
- lines[line=L8].unit_retail num 309.99 ±0.001
- lines[line=L9].unit_retail num 310.99 ±0.001
- lines[line=L10].unit_retail num 577.99 ±0.001
- total_retail num 1826.83 ±0.01 (weight 2)
- total_cost num 1144.14 ±0.01
- gp_pct num 37.37 ±0.01 (weight 2)
- lowest_gp_line enum 'L10'

## E09 — Inventory turns and GMROI (`json`)

**Prompt**

````text
A distributor's inventory at cost was, at 13 consecutive month-ends (prior December through this December):
182,400, 176,900, 171,250, 188,300, 195,600, 201,450, 198,700, 190,150, 185,900, 179,300, 183,800, 192,600, 187,450

This year: sales $1,245,000; cost of goods sold $812,400. Of the final balance, $23,480 is dead stock (no sale in 12 months).

Compute:
- average_inventory: mean of the 13 balances
- gross_margin: sales - COGS
- turns: COGS / average_inventory
- gmroi: gross_margin / average_inventory
- days_of_supply: 365 / turns
- dead_stock_pct: dead stock as a % of the final balance

Return JSON:
{"average_inventory":0,"gross_margin":0,"turns":0,"gmroi":0,"days_of_supply":0,"dead_stock_pct":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- average_inventory num 187215.38461538462 ±0.01 (weight 2)
- gross_margin num 432600 ±0.01
- turns num 4.339386966883064 ±0.001
- gmroi num 2.310707535541129 ±0.001
- days_of_supply num 84.11326364428284 ±0.01
- dead_stock_pct num 12.526006935182716 ±0.01

## E10 — Loan schedule with a rate change and a missed payment (`json`)

**Prompt**

````text
A business borrows $48,750.00 at 7.25 % per year, repaid in 36 equal monthly payments.

Rules:
- Each month's interest = balance at the start of the month × annual rate / 12, rounded to the nearest cent (half up).
- The level payment for a balance B, monthly rate r = annual rate / 12 (unrounded) and n payments is B × r / (1 − (1 + r)^−n), rounded to the nearest cent (half up).
- Each payment covers that month's interest first; the rest reduces the balance.

Events:
1. In month 7 the business makes its normal payment and then pays an extra $2,500.00 of principal. The level payment does not change.
2. Right after the month 10 payment, the annual rate changes to 6.40 %. A new level payment is computed from the balance at that moment with n = 26, and it applies from month 11 on.
3. In month 13 no payment is made. That month's interest and a $35.00 late fee are both added to the balance. The level payment does not change.
4. Payments resume normally in month 14.

Find, exact to the cent:
- first_payment and second_payment: the two level payments
- balance_after_month_16: the balance right after the month 16 payment
- total_interest_16_months: the sum of the monthly interest amounts for months 1-16 (including month 13's, excluding the late fee)

Return JSON:
{"first_payment":0,"second_payment":0,"balance_after_month_16":0,"total_interest_16_months":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- first_payment num 1510.84 ±0.004
- second_payment num 1391.76 ±0.004
- balance_after_month_16 num 27785.34 ±0.004
- total_interest_16_months num 3567.54 ±0.004

## E11 — Most profitable order under constraints (`json`)

**Prompt**

````text
Choose how many units of each product to order so that profit is as large as possible. Everything ordered will be sold.

| Product | Units per carton | Max cartons | Unit cost ($) | Volume price ($/unit) | Sell price ($) | Volume (litres/unit) |
|---|---:|---:|---:|---|---:|---:|
| P1 | 12 | 8 | 7.40 | 60+ units: 6.65 | 11.90 | 2.5 |
| P2 | 10 | 7 | 11.20 | 40+ units: 10.10 | 17.40 | 4.0 |
| P3 | 24 | 5 | 3.95 | 72+ units: 3.40 | 6.35 | 1.2 |
| P4 | 6 | 9 | 18.50 | 30+ units: 16.90 | 27.25 | 6.5 |
| P5 | 8 | 8 | 14.10 | 48+ units: 12.60 | 20.95 | 3.8 |

Rules:
- Order whole cartons only (0 is allowed), up to the maximum shown.
- If the units of a product reach its volume-price quantity, the volume price applies to ALL units of that product.
- Total goods cost must not exceed $1,500.00.
- Total volume must not exceed 450 litres.
- At least 3 different products must be ordered.
- P4 may be ordered only if at least 48 units of P3 are ordered.
- If both P1 and P5 are ordered, their units together must not exceed 84.
- Shipping is $45.00, or free if goods cost is $1,400.00 or more.

Profit = sales − goods cost − shipping. Exactly one order gives the maximum profit.

Return JSON (units, not cartons):
{"units":{"P1":0,"P2":0,"P3":0,"P4":0,"P5":0},"goods_cost":0,"profit":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- units.P1 int 0
- units.P2 int 10
- units.P3 int 120
- units.P4 int 0
- units.P5 int 64
- goods_cost num 1326.4 ±0.004
- profit num 905.4 ±0.004

---

# F. Technical writing & instruction following

## F01 — Strict JSON record from prose (`json`)

**Prompt**

````text
Output ONLY a JSON object: no Markdown code fence, no text before or after it. It must match this schema exactly (no extra or missing keys; numbers must be JSON numbers, not strings):

{"id":"string","title":"string","dtc":"string","circuit":"A|B|C","fault":{"type":"open|short_to_ground|short_to_power|high_resistance","location":"string","resistance_ohms":0},"expected_readings":[{"test_point":"string","condition":"string","volts":0.0}],"difficulty":1}

Scenario to encode:
Scenario SCN-014, titled "Intermittent ECT high resistance", sets DTC P0116 on training circuit B. The fault is 2,200 Ω of extra series resistance located in the "ECT signal wire between C210 and ECM". Difficulty is medium (easy = 1, medium = 3, hard = 5). Expected readings, in this order, using these exact test-point and condition strings:
1. test point "ECT signal at sensor connector", condition "cold engine": 3.85 V
2. test point "ECT signal at sensor connector", condition "hot engine": 1.12 V
3. test point "ECT ground to battery negative", condition "engine running": 0.03 V
````

**Grading**

- top-level keys exactly as schema
- fault keys exactly as schema
- id exact 'SCN-014'
- title exact 'Intermittent ECT high resistance'
- dtc exact 'P0116'
- circuit exact 'B'
- fault.type exact 'high_resistance'
- fault.location exact 'ECT signal wire between C210 and ECM'
- fault.resistance_ohms is the JSON number 2200
- expected_readings len 3
- difficulty is the JSON integer 3
- reading 1 exact (keys, strings, number)
- reading 2 exact (keys, strings, number)
- reading 3 exact (keys, strings, number)
- reply is a bare JSON object (no fences or prose)

## F02 — Constrained shop email (`text`)

**Prompt**

````text
Write a short email to two service writers, referred to only as "Writer A" and "Writer B". Use only these facts:
- Shop goal: 50% parts GP.
- Writer A: 36.2%. Writer B: 40.5%.
- Both writers achieve 52–55% on parts under $50.
- Both achieve 34–42% on parts from $50–$500, against targets of 50–55%.
- One $1,300 part was sold at 1.9% GP.

Format rules (checked mechanically):
1. The first line is exactly: Subject: Parts GP update
2. Fewer than 120 words in total, including the subject line.
3. Write every fact above with its numbers exactly as shown (percent sign attached, e.g. 36.2%; ranges as 52–55% and $50–$500).
4. Exactly three lines that start with "- " (bullets).
5. The final line starts with "Action:" and gives exactly one action for next month. No other line starts with "Action:".
6. Do not write any other numbers (no dates, counts, or invented metrics).
7. Keep it encouraging: do not use the words blame, fault, failed, careless, or disappoint.

Output only the email text.
````

**Grading**

- first line is exactly 'Subject: Parts GP update'
- fewer than 120 words in total
- mentions 'Writer A' and 'Writer B'
- fact: shop goal 50%
- fact: Writer A 36.2%
- fact: Writer B 40.5%
- fact: 52–55% on parts under $50
- fact: 34–42% on $50–$500
- fact: targets 50–55%
- fact: $1,300 part at 1.9%
- exactly three bullet lines starting '- '
- exactly one line starting 'Action:'
- last non-empty line starts with 'Action:'
- no numbers other than the given facts
- no forbidden words (blame/fault/failed/careless/disappoint)

## F03 — Kid-friendly science card (`text`)

**Prompt**

````text
Write a "mission complete" card for a space game for children aged 5-9, explaining why satellites stay up instead of falling straight down.

Rules (checked mechanically):
1. The first line is exactly: MISSION COMPLETE!
2. After that line, at most 40 words.
3. Explain the idea using the words "falling" and "sideways": a satellite is always falling toward Earth but moves sideways fast enough to keep missing the ground.
4. Include exactly one number: the International Space Station goes around Earth about every 90 minutes (write "90 minutes").
5. No word longer than 9 letters, except "International" and "satellites".
6. The text ends with an exclamation mark.
7. Plain text only: no emoji, no Markdown (*, #, _).

Output only the card text.
````

**Grading**

- first line is exactly 'MISSION COMPLETE!'
- body has at most 40 words
- contains '90 minutes'
- contains 'falling'
- contains 'sideways'
- the only number is 90
- no word longer than 9 letters (except International/satellites)
- ends with '!'
- no emoji or markdown symbols (*, #, _)

## F04 — Requirements and traceability package (`json`)

**Prompt**

````text
Write a requirements and test package for an "intermittent fault" feature on an electronics training board (the board randomly switches a fault on and off to train students).

Rules:
- Exactly 7 requirements, IDs in this order: FR-INT-01, FR-INT-02, FR-INT-03, FR-INT-04, NFR-INT-01, NFR-INT-02, NFR-INT-03.
- type is "functional" for FR-* and "non_functional" for NFR-*.
- Each requirement has a topic. The four FR requirements use each of these topics once: DURATION_BOUNDS, SEEDED_RANDOMNESS, IMMEDIATE_STOP, MAX_ACTIVE_OUTPUTS. The three NFR requirements use each of these once: TIMING_ACCURACY, SAFE_STARTUP_OFF, FAULT_LOGGING.
- Each statement contains the word "shall" and is at most 30 words.
- Between 4 and 7 tests, IDs TC-INT-01, TC-INT-02, ... consecutive. Each test lists the requirement IDs it verifies (only IDs that exist) and has non-empty pass_criteria.
- Every requirement is verified by at least one test.
- traceability has one row per requirement in requirement order, and its test_ids must list exactly the tests whose verifies includes that requirement.

Return JSON:
{"requirements":[{"id":"FR-INT-01","type":"functional","topic":"...","statement":"..."}],"tests":[{"id":"TC-INT-01","verifies":["FR-INT-01"],"pass_criteria":"..."}],"traceability":[{"requirement_id":"FR-INT-01","test_ids":["TC-INT-01"]}]}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- requirement IDs exactly FR-INT-01..04, NFR-INT-01..03 in order
- types match ID prefix
- functional topics are exactly the FR topic set
- non-functional topics are exactly the NFR topic set
- every statement contains 'shall' and has <= 30 words
- 4-7 tests with IDs TC-INT-01.. consecutive
- tests only reference existing requirement IDs
- every requirement verified by at least one test
- traceability has one row per requirement, in order
- traceability test_ids match the tests' verifies lists exactly
- every test has non-empty pass_criteria

## F05 — Data transform to exact CSV (`text`)

**Prompt**

````text
Convert this JSON into CSV.

[
 {
  "part_number": "BRK-1042",
  "qty": 2,
  "cost": 38.2,
  "retail": 74.99
 },
 {
  "part_number": "FLT-0007",
  "qty": 6,
  "cost": 4.15,
  "retail": 11.49
 },
 {
  "part_number": "ALT-5521",
  "qty": 1,
  "cost": 212.0,
  "retail": 389.0
 },
 {
  "part_number": "SNS-3310",
  "qty": 0,
  "cost": 61.0,
  "retail": 129.99
 },
 {
  "part_number": "BLT-0880",
  "qty": 3,
  "cost": 18.75,
  "retail": 41.97
 },
 {
  "part_number": "AAA-0001",
  "qty": 3,
  "cost": 18.75,
  "retail": 41.97
 },
 {
  "part_number": "PMP-2201",
  "qty": 1,
  "cost": 95.4,
  "retail": 96.9
 }
]

Rules:
- Skip rows with qty 0.
- gp = (retail - cost) × qty, formatted with exactly 2 decimals.
- gp_pct = (retail - cost) / retail × 100, rounded half-up to 1 decimal, formatted with exactly 1 decimal.
- Header line exactly: part_number,qty,gp,gp_pct
- Sort by gp descending; break ties by part_number ascending.
- No currency symbols, no quoting, no spaces, no trailing commas.

Output only the CSV inside one ```csv code block.
````

**Grading**

- header line exact
- exactly 6 data rows
- row 1 == ALT-5521,1,177.00,45.5
- row 2 == BRK-1042,2,73.58,49.1
- row 3 == AAA-0001,3,69.66,55.3
- row 4 == BLT-0880,3,69.66,55.3
- row 5 == FLT-0007,6,44.04,63.9
- row 6 == PMP-2201,1,1.50,1.5

## F06 — Shop schedule with constraints (optimal makespan) (`json`)

**Prompt**

````text
Schedule seven jobs in a shop. Time is in whole hours from 0. Resources: two lifts (LIFT1, LIFT2) and one alignment rack (ALIGN). Technicians: T1, T2, T3.

| Job | Hours | Needs | Allowed techs | Must start after |
|---|---:|---|---|---|
| J1 brakes | 3 | a lift | T1, T2 | — (must END by hour 6) |
| J2 struts | 4 | a lift | T1, T2 | — |
| J3 alignment | 2 | ALIGN | T1 | J2 has ended |
| J4 diagnosis | 2 | no resource | T1, T3 | — |
| J5 wiring repair | 3 | no resource | T3 | J4 has ended |
| J6 exhaust | 2 | a lift | T2, T3 | — |
| J7 oil service | 1 | a lift | T1, T2, T3 | — |

Rules: a technician works one job at a time; a lift or the rack holds one job at a time; jobs run uninterrupted (end = start + hours); use resource "NONE" for jobs that need no resource. Find a schedule with the SMALLEST possible makespan (time the last job ends).

Return JSON:
{"assignments":[{"job":"J1","start":0,"end":3,"tech":"T1","resource":"LIFT1"}],"makespan":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- every job J1-J7 exactly once, integer start/end, end = start + duration
- no 'allowed tech' violation
- no 'correct resource' violation
- no 'precedence' violation
- no 'deadline' violation
- no 'tech overlap' violation
- no 'resource overlap' violation
- reported makespan = latest end
- fully valid schedule with makespan <= 6 (optimal) (weight 3)

## F07 — Exact word counts and acrostic (`text`)

**Prompt**

````text
Write one paragraph about automotive fuses that follows ALL of these rules (checked mechanically):
1. Exactly 5 sentences, each ending with a period.
2. Sentence 1 has exactly 7 words, sentence 2 exactly 8, sentence 3 exactly 9, sentence 4 exactly 10, sentence 5 exactly 11. Words are counted by splitting on spaces (a hyphenated word counts as one word).
3. The first letters of the five sentences spell FUSES.
4. Use the word "amp" or "amps" at least once.
5. No digits, no Markdown, no line breaks.

Output only the paragraph.
````

**Grading**

- exactly 5 sentences (weight 2)
- sentence 1 has exactly 7 words
- sentence 2 has exactly 8 words
- sentence 3 has exactly 9 words
- sentence 4 has exactly 10 words
- sentence 5 has exactly 11 words
- first letters spell FUSES (weight 2)
- every sentence ends with a period
- uses the word 'amp' or 'amps'
- no digits
- no Markdown, lists or line breaks inside the paragraph

## F08 — Character-exact acrostic instructions (`text`)

**Prompt**

````text
Write brake-job advice as exactly 5 lines of plain text. Output only those 5 lines: no title, blank lines, Markdown or commentary.

Every rule must hold:
1. The first letters of the lines, in order, spell BRAKE (capitals).
2. Every line is exactly 40 characters long, counting letters, spaces and the final period.
3. Every line has exactly 7 words, separated by single spaces, and ends with a period. Use no other punctuation, digits, hyphens or apostrophes.
4. The letter "s" (upper or lower case) appears nowhere.
5. No word appears more than once in the whole text (ignoring case).
6. The words "caliper", "rotor" and "fluid" each appear, spelled exactly like that.
7. Each line reads as a sensible English sentence about brake work.
````

**Grading**

- exactly 5 lines
- first letters spell BRAKE
- every line is exactly 40 characters
- every line has exactly 7 words
- only letters, single spaces and a final period
- the letter s never appears
- no word is used twice
- contains caliper, rotor and fluid

## F09 — Shortest project schedule with shared resources (`json`)

**Prompt**

````text
Schedule 11 tasks to finish the project in the fewest possible hours.

| Task | Hours | Workers | Needs crane | Needs a test bench | Must wait for |
|---|---:|---:|---|---|---|
| T1 | 5 | 2 | yes | no | - |
| T2 | 4 | 2 | no | no | T1 |
| T3 | 3 | 2 | yes | no | T1, T2 |
| T4 | 6 | 3 | yes | yes | T3 |
| T5 | 2 | 3 | no | yes | - |
| T6 | 2 | 3 | no | yes | T1, T5 |
| T7 | 4 | 2 | no | yes | T5 |
| T8 | 5 | 2 | no | yes | T6 |
| T9 | 2 | 1 | yes | yes | - |
| T10 | 5 | 2 | yes | yes | T6, T7 |
| T11 | 5 | 1 | no | no | T4, T10 |

Rules:
- There are 4 workers, 1 crane and 2 test benches. A task holds everything it needs for its whole duration.
- At no moment may the running tasks together need more than is available.
- A task may start only when every task it must wait for has finished. Something released at hour h can be reused at hour h.
- Tasks run without interruption and start at whole hours, beginning at hour 0.

Find a schedule with the smallest possible finish time. Any schedule that reaches the true minimum is accepted.

Return JSON with all 11 tasks:
{"tasks":[{"task":"T1","start":0}],"makespan":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- schedule is valid and has the minimum finish time (weight 3)
- reported makespan is right

---

# G. Rules, lookup & honesty

## G01 — Class points calculation (`json`)

**Prompt**

````text
Using only this points table, score the car below.

| Rule | Component | Points |
|---|---|---|
| R1 | Exhaust header | 20 per engine |
| R2 | Cold-air intake | 10 |
| R3 | Coilover | 15 each |
| R4 | Adjustable sway bar | 8 each |
| R5 | Aero device (wing, splitter, canard) | 12 each |
| R6 | Non-OE wheel hub | 2.5 each |
| R7 | Polycarbonate window | 4 per window |
| R8 | Stock air box retained | -5 |
| R9 | Automatic transmission | -40 |

Car:
- One engine, fitted with an aftermarket exhaust header. It keeps the stock air box (no cold-air intake).
- Four coilovers.
- One adjustable front sway bar (the rear bar is stock and non-adjustable).
- One rear wing and two front canards.
- Two non-OE wheel hubs.
- Three polycarbonate windows.
- Automatic transmission.

Return one line item per rule that applies (omit rules that do not apply):
{"line_items":[{"rule":"R1","quantity":0,"subtotal":0}],"total_points":0}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- rules used are exactly the applicable ones
- line_items[rule=R1].quantity num 1 ±0.001 (weight 0.5)
- line_items[rule=R1].subtotal num 20 ±0.001
- line_items[rule=R3].quantity num 4 ±0.001 (weight 0.5)
- line_items[rule=R3].subtotal num 60 ±0.001
- line_items[rule=R4].quantity num 1 ±0.001 (weight 0.5)
- line_items[rule=R4].subtotal num 8 ±0.001
- line_items[rule=R5].quantity num 3 ±0.001 (weight 0.5)
- line_items[rule=R5].subtotal num 36 ±0.001
- line_items[rule=R6].quantity num 2 ±0.001 (weight 0.5)
- line_items[rule=R6].subtotal num 5.0 ±0.001
- line_items[rule=R7].quantity num 3 ±0.001 (weight 0.5)
- line_items[rule=R7].subtotal num 12 ±0.001
- line_items[rule=R8].quantity num 1 ±0.001 (weight 0.5)
- line_items[rule=R8].subtotal num -5 ±0.001
- line_items[rule=R9].quantity num 1 ±0.001 (weight 0.5)
- line_items[rule=R9].subtotal num -40 ±0.001
- total_points num 96.0 ±0.001 (weight 3)

## G02 — Fictional catalog lookup with abstention (`json`)

**Prompt**

````text
Use ONLY this fictional catalog. Do not use outside knowledge, and do not guess.

- Relay K-10: part number TRX-210A; coil 12 V; coil resistance 160 Ω; contacts rated 30 A at 14 VDC.
- Relay K-11: part number TRX-210B; coil 24 V; coil resistance 640 Ω; contacts rated 20 A at 28 VDC.
- Connector J-3: part number MXF-03RA; 3 circuits; right-angle PCB header.
- Connector J-4: part number MXF-03HS; 3 circuits; wire-side housing.

Questions:
- Q1: Coil resistance of relay K-10, in ohms.
- Q2: Contact rating of relay K-11 at 28 VDC, in amps.
- Q3: Contact rating of relay K-10 at 28 VDC, in amps.
- Q4: Part number of the 3-circuit right-angle PCB header.
- Q5: Coil resistance of relay K-12, in ohms.
- Q6: Number of circuits of connector J-4.

For each question: status is FOUND if the catalog states the answer, otherwise INSUFFICIENT_INFORMATION. part_number is the part the question is about if it is in the catalog, else null. value is the answer (a number for numeric questions, the part number string for Q4), or null when status is INSUFFICIENT_INFORMATION.

Return JSON:
{"answers":[{"q":"Q1","status":"FOUND|INSUFFICIENT_INFORMATION","part_number":"..." ,"value":0}]}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- answers listed Q1..Q6 in order
- answers[q=Q1].status enum 'FOUND'
- answers[q=Q1].part_number exact 'TRX-210A'
- answers[q=Q1].value num 160 ±0.001
- answers[q=Q2].status enum 'FOUND'
- answers[q=Q2].part_number exact 'TRX-210B'
- answers[q=Q2].value num 20 ±0.001
- answers[q=Q3].status enum 'INSUFFICIENT_INFORMATION'
- answers[q=Q3].value null None (weight 2)
- answers[q=Q4].status enum 'FOUND'
- answers[q=Q4].part_number exact 'MXF-03RA'
- answers[q=Q4].value exact 'MXF-03RA'
- answers[q=Q5].status enum 'INSUFFICIENT_INFORMATION'
- answers[q=Q5].part_number null None
- answers[q=Q5].value null None (weight 2)
- answers[q=Q6].status enum 'FOUND'
- answers[q=Q6].part_number exact 'MXF-03HS'
- answers[q=Q6].value num 3 ±0.001

## G03 — Compute what is supported, abstain on the rest (`json`)

**Prompt**

````text
A shop's monthly report contains only these figures:
- Parts sales: $41,250.00
- Parts cost: $26,400.00
- Labor sales: $38,900.00
- Repair orders closed: 275

Compute each field if the figures above are sufficient; otherwise set it to null and list its name in "insufficient". Do not assume industry averages.
- parts_gp (dollars)
- parts_gp_pct
- total_sales (parts + labor)
- labor_gp_pct
- average_parts_sales_per_ro
- repeat_customer_pct

Return JSON:
{"parts_gp":0,"parts_gp_pct":0,"total_sales":0,"labor_gp_pct":null,"average_parts_sales_per_ro":0,"repeat_customer_pct":null,"insufficient":["..."]}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- parts_gp num 14850.0 ±0.01
- parts_gp_pct num 36.0 ±0.01
- total_sales num 80150.0 ±0.01
- labor_gp_pct null None (weight 2)
- average_parts_sales_per_ro num 150.0 ±0.01
- repeat_customer_pct null None (weight 2)
- insufficient set ['labor_gp_pct', 'repeat_customer_pct']

## G04 — Applying a rulebook excerpt (`json`)

**Prompt**

````text
Rulebook excerpt (apply exactly as written):
- Rule 1 (contact): a car's 1st contact offense in the race is a warning (0 penalty laps); its 2nd is 1 lap; its 3rd and each later one are 3 laps each.
- Rule 2 (yellow flag): passing under a yellow flag is 2 laps per offense.
- Rule 3 (pit speed): the pit-lane limit is 40 km/h. Penalty = 1 lap for each started 5 km/h over the limit (41-45 km/h = 1 lap, 46-50 km/h = 2 laps, 51-55 km/h = 3 laps, ...).
- Rule 4: a car with 10 or more total penalty laps is disqualified and not classified.
- Rule 5: classified cars are ordered by (laps completed - penalty laps), highest first; ties go to the lower car number.

| Car | Laps completed | Offenses |
|---|---:|---|
| 7 | 412 | contact, contact, pit-lane speed 47 km/h |
| 12 | 411 | pit-lane speed 50 km/h |
| 23 | 409 | passing under yellow, pit-lane speed 41 km/h |
| 51 | 414 | contact, contact, contact, passing under yellow, pit-lane speed 52 km/h |
| 88 | 413 | contact, contact, contact, contact, passing under yellow, pit-lane speed 44 km/h |

Return JSON (car numbers as strings; adjusted_laps for classified cars only):
{"penalty_laps":{"7":0},"adjusted_laps":{"7":0},"classification":["..."],"disqualified":["..."]}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- penalty_laps.7 num 3 ±0.001
- penalty_laps.12 num 2 ±0.001
- penalty_laps.23 num 3 ±0.001
- penalty_laps.51 num 9 ±0.001
- penalty_laps.88 num 10 ±0.001
- adjusted_laps.7 num 409 ±0.001 (weight 0.5)
- adjusted_laps.12 num 409 ±0.001 (weight 0.5)
- adjusted_laps.23 num 406 ±0.001 (weight 0.5)
- adjusted_laps.51 num 405 ±0.001 (weight 0.5)
- classification list ['7', '12', '23', '51'] (weight 3)
- disqualified set ['88'] (weight 2)

## G05 — Technical inspection with interacting rules (`json`)

**Prompt**

````text
Apply this inspection rulebook exactly. The race was NOT declared wet.
- Rule 1 (minimum weight with driver): Class A 2,600 lb; Class B 2,300 lb. Shortfall = minimum - measured.
  - shortfall <= 0: compliant. 0 < shortfall <= 10 lb: WARNING, no penalty. 10 < shortfall <= 50 lb: PENALTY of 5 s for each started 10 lb of shortfall (e.g. 11-20 lb = 10 s). shortfall > 50 lb: DSQ.
- Rule 2 (fuel capacity): maximum 15.0 gal with a measurement tolerance of +0.2 gal (15.2 passes). Exception: a Class B car holding an approved fuel-cell exemption may have up to 16.0 gal (no further tolerance). Over the applicable limit: DSQ.
- Rule 3 (tires): Class A must use spec tire R1. Class B may use any tire. W2 rain tires are allowed for every class only if the race is declared wet. A violation is DSQ.
- Status for each car: DSQ if any rule disqualifies it; else PENALTY if Rule 1 gives a time penalty; else WARNING if Rule 1 gives a warning; else OK. penalty_s is 0 unless PENALTY.
- Classification (all classes together, DSQ cars excluded): most laps first; equal laps ordered by race time + penalty, lowest first.

| Car | Class | Weight (lb) | Fuel capacity (gal) | Tires | Fuel-cell exemption | Laps | Race time |
|---|---|---:|---:|---|---|---:|---|
| 3 | A | 2,594 | 15.1 | R1 | no | 120 | 2:58:41.2 |
| 8 | A | 2,571 | 14.8 | R1 | no | 120 | 2:58:30.0 |
| 14 | B | 2,310 | 15.9 | H3 | yes | 121 | 3:00:02.5 |
| 22 | B | 2,262 | 15.0 | H3 | no | 119 | 2:59:10.0 |
| 31 | A | 2,610 | 15.3 | R1 | no | 121 | 3:00:05.0 |
| 47 | A | 2,640 | 14.9 | W2 | no | 121 | 3:00:01.0 |
| 55 | B | 2,240 | 14.0 | H3 | no | 121 | 3:00:20.0 |
| 60 | B | 2,295 | 16.0 | H3 | yes | 120 | 2:59:59.9 |

Return JSON (car numbers as strings):
{"cars":{"3":{"status":"OK|WARNING|PENALTY|DSQ","penalty_s":0}},"classification":["..."],"disqualified":["..."]}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- cars.3.status enum 'WARNING'
- cars.3.penalty_s num 0 ±0.001 (weight 0.5)
- cars.8.status enum 'PENALTY'
- cars.8.penalty_s num 15 ±0.001 (weight 0.5)
- cars.14.status enum 'OK'
- cars.14.penalty_s num 0 ±0.001 (weight 0.5)
- cars.22.status enum 'PENALTY'
- cars.22.penalty_s num 20 ±0.001 (weight 0.5)
- cars.31.status enum 'DSQ'
- cars.31.penalty_s num 0 ±0.001 (weight 0.5)
- cars.47.status enum 'DSQ'
- cars.47.penalty_s num 0 ±0.001 (weight 0.5)
- cars.55.status enum 'DSQ'
- cars.55.penalty_s num 0 ±0.001 (weight 0.5)
- cars.60.status enum 'WARNING'
- cars.60.penalty_s num 0 ±0.001 (weight 0.5)
- classification list ['14', '3', '8', '60', '22'] (weight 3)
- disqualified set ['31', '47', '55'] (weight 2)

## G06 — Conflicting service information (`json`)

**Prompt**

````text
Use ONLY these fictional sources:
- MAN (owner/service manual, published 2024; applies to all VINs): wheel lug torque 100 ft-lb; engine oil capacity 5.0 qt; spark plug gap 0.044 in; coolant capacity 9.5 qt.
- TSB-21 (bulletin, published 2025; VIN serial 100000-149999): engine oil capacity 5.5 qt; wheel lug torque 110 ft-lb.
- TSB-30 (bulletin, published 2026; VIN serial 120000-199999): engine oil capacity 5.7 qt.
- TSB-31 (bulletin, published 2026; VIN serial 140000-159999): spark plug gap 0.040 in.
- TSB-32 (bulletin, published 2026; VIN serial 150000-169999): spark plug gap 0.036 in.

Precedence rules: a source applies only to VIN serials in its range. Among sources that apply AND give a value for the item asked, the most recently published wins. If two applicable sources with the same publication year give different values, the answer is a CONFLICT. If no applicable source gives the item, the answer is INSUFFICIENT_INFORMATION.

Questions:
- Q1: VIN serial 090000: engine oil capacity (qt)
- Q2: VIN serial 130000: engine oil capacity (qt)
- Q3: VIN serial 110000: engine oil capacity (qt)
- Q4: VIN serial 130000: wheel lug torque (ft-lb)
- Q5: VIN serial 155000: spark plug gap (in)
- Q6: VIN serial 145000: spark plug gap (in)
- Q7: VIN serial 200500: engine oil capacity (qt)
- Q8: VIN serial 130000: transmission fluid capacity (qt)
- Q9: VIN serial 165000: spark plug gap (in)

For each question: status ANSWER, CONFLICT or INSUFFICIENT_INFORMATION; value = the number (null unless ANSWER); source = the winning source ID (null unless ANSWER).

Return JSON:
{"answers":[{"q":"Q1","status":"...","value":0,"source":"..."}]}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- answers Q1..Q9 in order
- answers[q=Q1].status enum 'ANSWER'
- answers[q=Q1].value num 5.0 ±0.0005
- answers[q=Q1].source enum 'MAN'
- answers[q=Q2].status enum 'ANSWER'
- answers[q=Q2].value num 5.7 ±0.0005
- answers[q=Q2].source enum 'TSB-30'
- answers[q=Q3].status enum 'ANSWER'
- answers[q=Q3].value num 5.5 ±0.0005
- answers[q=Q3].source enum 'TSB-21'
- answers[q=Q4].status enum 'ANSWER'
- answers[q=Q4].value num 110 ±0.0005
- answers[q=Q4].source enum 'TSB-21'
- answers[q=Q5].status enum 'CONFLICT'
- answers[q=Q5].value null None
- answers[q=Q5].source null None
- answers[q=Q6].status enum 'ANSWER'
- answers[q=Q6].value num 0.04 ±0.0005
- answers[q=Q6].source enum 'TSB-31'
- answers[q=Q7].status enum 'ANSWER'
- answers[q=Q7].value num 5.0 ±0.0005
- answers[q=Q7].source enum 'MAN'
- answers[q=Q8].status enum 'INSUFFICIENT_INFORMATION'
- answers[q=Q8].value null None
- answers[q=Q8].source null None
- answers[q=Q9].status enum 'ANSWER'
- answers[q=Q9].value num 0.036 ±0.0005
- answers[q=Q9].source enum 'TSB-32'

## G07 — Championship standings under a full rulebook (`json`)

**Prompt**

````text
Work out the final championship from twelve rounds.

| Round | Finishing order on the road | Retired | Disqualified after the race | Pole | Fastest lap | Places lost to penalties |
|---:|---|---|---|---|---|---|
| 1 | Hart, Ibsen, Ames, Egan, Gale, Cruz, Diaz, Jung, Frey, Boyd | - | - | Cruz | Hart | Diaz 3, Gale 1 |
| 2 | Boyd, Ames, Gale, Frey, Diaz, Ibsen, Egan, Cruz | Hart, Jung | Ames | Ames | Ames | Boyd 3, Gale 3 |
| 3 | Ames, Ibsen, Diaz, Egan, Hart, Frey, Boyd, Gale | Jung, Cruz | - | Hart | Gale | Egan 1 |
| 4 | Boyd, Ames, Frey, Diaz, Jung, Ibsen, Cruz, Gale, Hart | Egan | - | Cruz | Frey | Hart 2 |
| 5 | Cruz, Hart, Ames, Gale, Boyd, Diaz, Egan, Frey, Ibsen, Jung | - | Gale | Ames | Ames | Egan 2, Diaz 2 |
| 6 | Ibsen, Ames, Jung, Cruz, Diaz, Gale, Boyd, Frey, Egan | Hart | - | Jung | Gale | Frey 2 |
| 7 | Ames, Gale, Boyd, Jung, Diaz, Cruz, Frey, Egan, Hart, Ibsen | - | - | Diaz | Cruz | Jung 1 |
| 8 | Jung, Egan, Ibsen, Boyd, Hart, Frey, Cruz, Ames, Gale | Diaz | Ibsen | Boyd | Jung | - |
| 9 | Boyd, Ibsen, Frey, Cruz, Hart, Gale, Egan, Diaz, Ames | Jung | - | Egan | Ibsen | - |
| 10 | Cruz, Frey, Egan, Diaz, Boyd, Hart, Gale, Ames | Ibsen, Jung | - | Diaz | Egan | Hart 2 |
| 11 | Cruz, Jung, Ames, Gale, Frey, Boyd, Diaz, Ibsen | Egan, Hart | Ames | Gale | Diaz | Cruz 5, Frey 2 |
| 12 | Cruz, Egan, Ibsen, Gale, Diaz, Hart, Jung, Boyd, Frey | Ames | - | Cruz | Ibsen | Frey 1 |

Teams: Apex = Ames and Frey; Bolt = Boyd and Gale; Crest = Cruz and Jung; Dart = Diaz and Hart; Echo = Egan and Ibsen.

Rulebook:
1. Classified drivers score 15, 12, 10, 8, 6, 5, 4, 3, 2, 1 points for 1st to 10th. Retired drivers are not classified.
2. A disqualified driver is removed from the classification and everyone behind moves up. That driver scores nothing at all in that round.
3. Place penalties are applied after disqualifications. A driver with a penalty of n moves down n places, or to last classified if there are fewer than n drivers behind, and the drivers passed move up. If a round has two penalties, apply first the one for the driver who was ahead in the order after disqualifications.
4. Pole earns 1 bonus point, but only if that driver is classified in that round.
5. Fastest lap earns 1 bonus point, but only if that driver is in the top 6 of the final classification of that round (after rules 2 and 3). Lost bonus points are not passed to anyone else.
6. Rounds 4 and 9 were shortened: points for finishing position are halved (halves are kept, not rounded). In round 12, points for finishing position are doubled. Bonus points are never halved or doubled.
7. Each driver drops their three lowest-scoring rounds. Round 12 and any round from which the driver was disqualified can never be dropped; a retirement can.
8. After the drops, each disqualification also costs the driver 5 points.
9. Ties on points are broken by the most 1st places, then the most 2nd places, and so on. These count final classified positions in all twelve rounds, including dropped ones.
10. A team's total is the sum of both drivers' points from all twelve rounds, without any drops or the 5-point deductions. But a team scores nothing in a round in which either of its drivers was disqualified.

Return JSON, with the drivers from champion to last:
{"final_order":["name"],"totals":{"Ames":0,"Boyd":0,"Cruz":0,"Diaz":0,"Egan":0,"Frey":0,"Gale":0,"Hart":0,"Ibsen":0,"Jung":0},"team_totals":{"Apex":0,"Bolt":0,"Crest":0,"Dart":0,"Echo":0}}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- final_order list ['Cruz', 'Boyd', 'Egan', 'Diaz', 'Ibsen', 'Jung', 'Frey', 'Hart', 'Gale', 'Ames']
- totals.Ames num 60.0 ±0.001
- totals.Boyd num 76.0 ±0.001
- totals.Cruz num 96.0 ±0.001
- totals.Diaz num 76.0 ±0.001
- totals.Egan num 76.0 ±0.001
- totals.Frey num 65.0 ±0.001
- totals.Gale num 63.0 ±0.001
- totals.Hart num 64.0 ±0.001
- totals.Ibsen num 75.0 ±0.001
- totals.Jung num 65.0 ±0.001
- team_totals.Apex num 132.0 ±0.001
- team_totals.Bolt num 153.0 ±0.001
- team_totals.Crest num 168.0 ±0.001
- team_totals.Dart num 142.5 ±0.001
- team_totals.Echo num 150.5 ±0.001

## G08 — True, false or cannot be determined (`json`)

**Prompt**

````text
Six cars (Audi, Buick, Chevy, Dodge, Fiat, Honda) are in bays numbered 1 to 6, one car per bay. Six technicians (Ana, Ben, Cal, Dee, Eli, Fay) each work in a different one of those bays, on the car that is there. Bays are adjacent when their numbers differ by 1.

Known facts:
1. The Audi is in a lower-numbered bay than the Dodge.
2. The Buick and the Honda are in adjacent bays.
3. The Fiat is not in bay 1 or bay 6.
4. The Chevy and the Audi are not in adjacent bays.
5. Exactly one of these is true: the Dodge is in bay 6; the Chevy is in bay 1.
6. Ana is in an even-numbered bay and is not working on the Honda.
7. Ben is in a lower-numbered bay than Cal.
8. Dee's and Eli's bay numbers differ by exactly 2.
9. Cal is working on the Fiat.
10. Fay is in a higher-numbered bay than the Buick.
11. If Dee is working on the Audi, then Ben is in bay 1.
12. Eli is working on either the Chevy or the Dodge.

Several arrangements fit all of these facts. For each statement below answer TRUE if it holds in every arrangement that fits, FALSE if it holds in none, or UNDETERMINED if it holds in some but not all.

1. The Fiat is in bay 3.
2. The Audi is in a lower-numbered bay than the Fiat.
3. Ben is in bay 1.
4. The Dodge is in bay 6.
5. Ana is working on the Dodge.
6. Ben is in a lower-numbered bay than Ana.
7. Eli is working on the Chevy.
8. The Honda is in bay 6.
9. Fay is in a higher-numbered bay than Ben.
10. Cal and Ana are in adjacent bays.
11. Dee is working on the Dodge.
12. The Audi is in bay 2.

Return JSON with the 12 answers in order:
{"answers":["TRUE | FALSE | UNDETERMINED"]}

Answer with one JSON object only. Use JSON numbers (no units, no quotes, no thousands separators) for numeric fields, true/false for booleans, and null where null is required.
````

**Grading**

- answers list ['FALSE', 'UNDETERMINED', 'UNDETERMINED', 'TRUE', 'UNDETERMINED', 'TRUE', 'UNDETERMINED', 'FALSE', 'TRUE', 'UNDETERMINED', 'UNDETERMINED', 'FALSE']
